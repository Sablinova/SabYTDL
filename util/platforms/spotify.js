const { updateStatus, updateStatusPercent } = require(`../downloadManager`).default;

const SPOTIFY_UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36`;

const parseSpotifyRef = (input) => {
    const raw = `${input || ``}`.trim();
    if(!raw) return null;
    const uriMatch = raw.match(/^spotify:(track|album|playlist|artist):([A-Za-z0-9]+)$/i);
    if(uriMatch) return { kind: uriMatch[1].toLowerCase(), id: uriMatch[2] };
    try {
        const parsed = new URL(raw);
        const parts = parsed.pathname.split(`/`).filter(Boolean).filter(p => !/^intl-[a-z-]+$/i.test(p));
        const kind = (parts[0] || ``).toLowerCase();
        const id = (parts[1] || ``).split(`?`)[0];
        if([`track`, `album`, `playlist`, `artist`].includes(kind) && /^[A-Za-z0-9]+$/.test(id)) {
            return { kind, id };
        }
    } catch(e) {}
    return null;
};

const fetchWithTimeout = async (url, options = {}, timeoutMs = 8000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, Object.assign({}, options, { signal: controller.signal }));
    } finally {
        clearTimeout(timer);
    }
};

const readErrorDetail = async (r) => {
    const raw = await r.text().catch(() => ``);
    if(!raw) return { message: `HTTP ${r.status}`, raw: ``, premiumRequired: false };
    try {
        const parsed = JSON.parse(raw);
        const msg = (parsed && parsed.error && parsed.error.message) || parsed.message || raw;
        return { message: `${msg}`, raw, premiumRequired: /active premium/i.test(`${msg}`) };
    } catch(e) {
        return { message: raw.slice(0, 200), raw, premiumRequired: /active premium/i.test(raw) };
    }
};

const extractEmbedImages = (entity) => {
    const rawImgs = (entity && entity.visualIdentity && Array.isArray(entity.visualIdentity.image) && entity.visualIdentity.image)
        || (entity && entity.coverArt && Array.isArray(entity.coverArt.sources) && entity.coverArt.sources)
        || [];
    return rawImgs
        .filter(img => img && img.url)
        .map(img => ({
            url: img.url,
            width: Number(img.maxWidth || img.width || 0) || 300,
            height: Number(img.maxHeight || img.height || 300) || 300,
        }));
};

const resolvePublicSpotify = async (query, { ignoreStderr = false } = {}) => {
    const ref = parseSpotifyRef(query);
    if(!ref) return null;

    const cleanUrl = `https://open.spotify.com/${ref.kind}/${ref.id}`;
    if(!ignoreStderr) {
        updateStatus(`Resolving Spotify ${ref.kind} metadata (public fallback)...`);
    }

    // 1. Try Spotify's public embed page (__NEXT_DATA__) — works without Premium or API keys.
    try {
        const resp = await fetchWithTimeout(`https://open.spotify.com/embed/${ref.kind}/${ref.id}`, {
            headers: { 'User-Agent': SPOTIFY_UA },
        });
        if(resp.ok) {
            const html = await resp.text();
            const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
            if(match && match[1]) {
                const nextData = JSON.parse(match[1]);
                const entity = nextData && nextData.props && nextData.props.pageProps && nextData.props.pageProps.state && nextData.props.pageProps.state.data && nextData.props.pageProps.state.data.entity;
                if(entity && (entity.name || entity.title)) {
                    const images = extractEmbedImages(entity);
                    const entityType = (entity.type || ref.kind).toLowerCase();

                    if(entityType === `track`) {
                        const artists = Array.isArray(entity.artists) && entity.artists.length > 0
                            ? entity.artists.map(a => ({ name: a.name || ``, external_urls: { spotify: a.uri ? `https://open.spotify.com/artist/${a.uri.split(`:`).pop()}` : null } }))
                            : [{ name: entity.subtitle || ``, external_urls: { spotify: null } }];
                        return {
                            type: `track`,
                            name: entity.name || entity.title,
                            artists,
                            duration_ms: Number(entity.duration) || 0,
                            id: ref.id,
                            external_urls: { spotify: cleanUrl },
                            album: { name: null, images },
                            images,
                            _publicFallback: true,
                        };
                    }

                    if(Array.isArray(entity.trackList) && entity.trackList.length > 0) {
                        const items = entity.trackList
                            .filter(t => t && (t.title || t.name))
                            .map((t, idx) => {
                                const trackRef = parseSpotifyRef(t.uri || ``);
                                const trackId = trackRef ? trackRef.id : null;
                                const trackUrl = trackId ? `https://open.spotify.com/track/${trackId}` : cleanUrl;
                                return {
                                    type: `track`,
                                    name: t.title || t.name,
                                    artists: [{ name: `${t.subtitle || entity.subtitle || ``}`.replace(/\u00a0/g, ` `), external_urls: { spotify: null } }],
                                    duration_ms: Number(t.duration) || 0,
                                    id: trackId || `${ref.id}-${idx + 1}`,
                                    external_urls: { spotify: trackUrl },
                                    album: { name: entityType === `album` ? (entity.name || entity.title) : null, images, total_tracks: entity.trackList.length },
                                    track_number: idx + 1,
                                    images,
                                };
                            });
                        return {
                            type: entityType,
                            name: entity.name || entity.title,
                            artists: [{ name: `${entity.subtitle || ``}`.replace(/\u00a0/g, ` `), external_urls: { spotify: null } }],
                            duration_ms: 0,
                            id: ref.id,
                            external_urls: { spotify: cleanUrl },
                            images,
                            tracks: { items },
                            _publicFallback: true,
                        };
                    }
                }
            }
        }
    } catch(e) {
        console.warn(`spotify embed fallback failed: ${e.message || e}`);
    }

    // 2. Minimal fallback via Spotify's public oEmbed endpoint.
    try {
        const resp = await fetchWithTimeout(`https://open.spotify.com/oembed?url=${encodeURIComponent(cleanUrl)}`, {
            headers: { 'User-Agent': SPOTIFY_UA },
        });
        if(resp.ok) {
            const oembed = await resp.json();
            if(oembed && oembed.title) {
                const images = oembed.thumbnail_url ? [{
                    url: oembed.thumbnail_url,
                    width: Number(oembed.thumbnail_width) || 300,
                    height: Number(oembed.thumbnail_height) || 300,
                }] : [];
                return {
                    type: ref.kind,
                    name: oembed.title,
                    artists: [{ name: ``, external_urls: { spotify: null } }],
                    duration_ms: 0,
                    id: ref.id,
                    external_urls: { spotify: cleanUrl },
                    album: { name: null, images },
                    images,
                    _publicFallback: true,
                };
            }
        }
    } catch(e) {
        console.warn(`spotify oembed fallback failed: ${e.message || e}`);
    }

    return null;
};

// extend will just be the api token stuff
const parseTrack = (obj, track, extend) => {
    if(!track || typeof track !== `object`) return null;
    if(!track.album && obj?.type == `album`) track.album = obj;

    const artistList = (track.artists || (track.album && track.album.artists ? track.album.artists : (obj && obj.artists))) || [{ name: null, external_urls: { spotify: null } }];
    const primaryArtist = artistList[0] || { name: null, external_urls: { spotify: null } };
    const rawImages = (track.album && track.album.images ? track.album.images : track.images ? track.images : (obj && obj.images ? obj.images : [])) || [];

    const parsed = {
        title: track.name,
        artist: primaryArtist.name || null,
        artist_url: (primaryArtist.external_urls && primaryArtist.external_urls.spotify) || null,
        album: track.album ? track.album.name : null,
        license: track.copyrights && track.copyrights[0] ? track.copyrights[0].text : null,
        duration: track.duration_ms ? track.duration_ms / 1000 : null,
        id: track.id,
        thumbnails: rawImages.slice().sort((a, b) => (a.width || 0) < (b.width || 0) ? 1 : -1).reverse(),
        url: track.external_urls ? track.external_urls.spotify : null,
        entry_number: track.album && track.track_number ? track.track_number : null,
        entry_total: track.album && track.album.total_tracks ? track.album.total_tracks : null,
        type: track.type,
        _type: track.type,
        _publicFallback: Boolean(track._publicFallback || (obj && obj._publicFallback)),
    };

    parsed.creator = parsed.artist;
    parsed.creator_url = parsed.artist_url;

    if(track.tracks && Array.isArray(track.tracks.items) && track.tracks.items.length > 0) {
        parsed.entries = track.tracks.items.map(o => parseTrack(obj, o)).filter(Boolean);
    } else if(Array.isArray(track.items) && track.items.length > 0) {
        parsed.entries = track.items.map(o => parseTrack(obj, o)).filter(Boolean);
    };

    if(extend && extend.access_token) {
        return new Promise(async res => {
            console.log(`extending`)

            if(track.type == `artist`) {
                const artistAlbums = await module.exports.resolve(extend, { query: track.id, ignoreStderr: true, useEndpoint: `artists/%(url)s/albums?include_groups=album` });
                if(artistAlbums && Array.isArray(artistAlbums.items)) {
                    parsed.entries = artistAlbums.items.map(o => parseTrack(o, o)).filter(Boolean);
                }
            };

            res(parsed);
        })
    } else {
        if((track.type == `album` || track.type == `playlist`) && !parsed.entries) {
            parsed.entries = [{ album: true }];
        }

        return parsed;
    }
};

module.exports = {
    resolvePublic: resolvePublicSpotify,
    parseSpotifyRef,
    resolve: (token, opts) => new Promise(async (res) => {
        if(!opts && token && token.query) {
            opts = token;
            token = null;
        }
        const { access_token, token_type } = token || {};
        const { query, ignoreStderr, useEndpoint } = opts || {};
        if(!query) return res(null);

        const id = (query.includes(`/`) ? query.split(`/`).pop() : query.includes(`:`) ? query.split(`:`).pop() : query).split(`?`)[0]

        const parsedURL = require(`url`).parse(query, true);

        if(!ignoreStderr) {
            updateStatus(`Resolving Spotify URL...`);
            updateStatusPercent([-1, 0])
        };

        let body = null;
        let sawForbidden = false;
        let premiumRequired = false;

        const parse = async () => {
            let n = 0;

            if(body.tracks && Array.isArray(body.tracks.items)) while(body.tracks.next) {
                n++;
                console.log(`next page (${n})`);
                if(!ignoreStderr) {
                    updateStatus(`Retrieving additional tracks...`);
                    updateStatusPercent([body.tracks.items.length, body.tracks.total]);
                }
                const r = await fetchWithTimeout(body.tracks.next, { headers: { 'Authorization': `${token_type} ${access_token}` } });
                if(!r.ok) break;
                const next = await r.json().catch(() => null);
                if(!next || !Array.isArray(next.items)) break;
                body.tracks.items.push(...next.items);
                body.tracks.next = next.next;
            };

            if(body.tracks && Array.isArray(body.tracks.items) && body.tracks.items[0] && body.tracks.items[0].track) {
                body.tracks.items = body.tracks.items.map((o, i) => Object.assign(body.tracks.items[i], o.track, { track: null }));
            }

            n = 0;

            while(body.next && Array.isArray(body.items)) {
                n++;
                console.log(`next page (${n})`);
                if(!ignoreStderr) {
                    updateStatus(`Retrieving additional tracks...`);
                    updateStatusPercent([body.items.length, body.total]);
                }
                const r = await fetchWithTimeout(body.next, { headers: { 'Authorization': `${token_type} ${access_token}` } });
                if(!r.ok) break;
                const next = await r.json().catch(() => null);
                if(!next || !Array.isArray(next.items)) break;
                body.items.push(...next.items);
                body.next = next.next;
            };

            if(Array.isArray(body.items) && body.items[0] && body.items[0].track) {
                body.items = body.items.map((o, i) => Object.assign(body.items[i], o.track, { track: null }));
            }

            res(body);
        };

        if(access_token && token_type) {
            let endpoints = [ `tracks`, `albums`, `artists`, `playlists/%(url)s/tracks` ];

            if(useEndpoint) {
                endpoints = [ useEndpoint ]
            } else if(parsedURL.pathname) {
                const n = parsedURL.pathname.split(`/`).filter(Boolean).filter(p => !/^intl-[a-z-]+$/i.test(p)).slice(0, 1).join(``) + `s`;
                if(n && n !== `s`) {
                    console.log(`prioritizing ${n}`);
                    if(endpoints.indexOf(n) != -1) endpoints.splice(endpoints.indexOf(n), 1);
                    endpoints.unshift(n);
                }
            }

            for(const i in endpoints) {
                const endpoint = endpoints[i];
                let unauthorized = false;

                await new Promise(done => {
                    const use = useEndpoint ? query : id;
                    let url = `https://api.spotify.com/v1/${endpoint.includes(`%(url)s`) ? endpoint.replace(`%(url)s`, encodeURIComponent(use)) : endpoint + `/${encodeURIComponent(use)}`}`;

                    if(!ignoreStderr) {
                        updateStatus(`Resolving ${endpoint.endsWith(`s`) ? endpoint.slice(0, -1) : endpoint} with "${use}"...`);
                        updateStatusPercent([Number(i)+1, endpoints.length]);
                    }

                    console.log(url);

                    fetchWithTimeout(url, { headers: { 'Authorization': `${token_type} ${access_token}` } }).then(async r => {
                        if(r.ok) {
                            r.json().then(resp => {
                                if(resp && !resp.error) body = resp;
                                done();
                            }).catch(e => {
                                console.error(`${e}`);
                                done();
                            });
                        } else {
                            const detail = await readErrorDetail(r);
                            console.error(`spotify returned code ${r.status} for ${endpoint}: ${detail.message}`);
                            if(r.status === 401 || r.status === 403) {
                                unauthorized = true;
                                sawForbidden = true;
                                if(detail.premiumRequired) premiumRequired = true;
                            }
                            done();
                        }
                    }).catch(e => {
                        console.error(`spotify request failed: ${e}`);
                        done();
                    });
                });

                if(body || unauthorized) break;
            };
        }

        if(body) {
            return parse();
        }

        if(!useEndpoint) {
            if(premiumRequired) {
                console.warn(`Spotify API requires an active Premium subscription for the Developer app owner; falling back to public Spotify metadata.`);
            } else if(sawForbidden) {
                console.warn(`Spotify API returned 401/403; falling back to public Spotify metadata.`);
            }
            const fallback = await resolvePublicSpotify(query, { ignoreStderr });
            if(fallback) return res(fallback);
        }

        res(null);
    }),
    listFormats: (token, opts) => new Promise(async res => {
        if(!opts && token && token.query) {
            opts = token;
            token = null;
        }
        const { query, ignoreStderr } = opts || {};
        module.exports.resolve(token, { query, ignoreStderr }).then(async obj => {
            if(!obj) return res(null);

            const retObj = { type: obj.type || `Listing`, thumbnails: [] };

            if(obj.copyrights && obj.copyrights[0]) retObj.license = obj.copyrights[0].text;

            const parsed = await parseTrack(obj, obj, obj._publicFallback ? null : token);
            if(!parsed || typeof parsed !== `object`) return res(null);
            Object.assign(retObj, parsed);

            console.log(retObj);

            res(retObj);
        }).catch(e => {
            console.error(`spotify listFormats error: ${e}`);
            res(null);
        });
    }),
    search: (token, opts) => new Promise(async res => {
        const { access_token, token_type } = token || {};
        const { query, count = 10 } = opts || {};
        if(!access_token || !token_type || !query) return res(null);

        fetchWithTimeout(`https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=track&limit=${Math.min(50, count)}`, {
            headers: {
                Authorization: `${token_type} ${access_token}`
            }
        }).then(async r => {
            if(!r.ok) {
                const detail = await readErrorDetail(r);
                console.error(`spotify search returned code ${r.status}: ${detail.message}`);
                return res(null);
            }
            const json = await r.json().catch(() => null);
            if(!json || json.error) return res(null);
            const parsed = await parseTrack(json, json, token);
            if(!parsed || typeof parsed !== `object`) return res(null);
            res(Object.assign(parsed, {
                extractor: `spotify:search`,
                extractor_key: `SpotifySearch`,
                title: query,
            }));
        }).catch(e => {
            console.error(`search error: ${e}`);
            res(null);
        });
    }),
    musicdata: (token, id) => new Promise(async res => {
        const { access_token, token_type } = token || {};
        if(!access_token || !token_type || !id) return res(null);

        fetchWithTimeout(`https://api.spotify.com/v1/audio-features/${id}`, {
            headers: { Authorization: `${token_type} ${access_token}` }
        }).then(async r => {
            if(!r.ok) return res(null);
            const json = await r.json().catch(() => null);
            res(json && !json.error ? json : null);
        }).catch(e => {
            console.error(`musicdata error: ${e}`);
            res(null);
        });
    })
}