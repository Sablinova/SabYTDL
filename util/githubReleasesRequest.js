module.exports = (creator, repo) => new Promise(async (res) => {
    const headers = { "User-Agent": "node" };
    if (global.testrun && process.env["GITHUB_TOKEN"]) {
        headers["Authorization"] = process.env["GITHUB_TOKEN"];
    }
    fetch(`https://api.github.com/repos/${creator}/${repo}/releases?page=1&per_page=1`, { headers }).then(async response => {
        if (response.status == 200) {
            const r = await response.json();
            if (!Array.isArray(r) || !r[0]) {
                return res({ error: `No releases found for ${creator}/${repo}` });
            }
            return res({
                version: r[0].tag_name,
                assets: r[0].assets.map(d => ({
                    name: d.name,
                    url: d.browser_download_url
                })),
                url: r[0].html_url,
                response: r[0]
            });
        } else {
            console.error(`GH request code ${response.status} (${creator}/${repo})`);
            res({ error: `GitHub response was not 200 (${response.status})` });
        }
    }).catch(e => {
        console.error(`GH request (${creator}/${repo}): ${e}${e.cause ? ` (cause: ${e.cause})` : ``} @ ${e.stack}`);
        res({ error: e.message || e });
    });
});
