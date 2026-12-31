const getSaveOptions = (node, info, overrideDownloadObj, {
    getConvertOnly = false,
    ignore = [],
}={}) => {
    const formatConversionTextbox = node.querySelector(`#outputExtension`) || { value: null };
    
    console.log(`getting save opts of:`, info)

    let convertInfo = { ext: formatConversionTextbox.value };

    let convert = (info.selectedConversion && hasFFmpeg) ? true : false;

    const trimValues = {};
    const trimOptionsEl = node.querySelector(`#trimOptions`);
    const trimFromEl = node.querySelector(`#trimFrom`);
    const trimToEl = node.querySelector(`#trimTo`);
    if(hasFFmpeg && trimOptionsEl && !trimOptionsEl.classList.contains(`d-none`) && trimFromEl && trimToEl && !trimFromEl.disabled && !trimToEl.disabled) {
        const fromMs = Number(trimFromEl.value) || 0;
        const toMs = Number(trimToEl.value) || 0;
        const maxMs = Number(trimToEl.max) || 0;
        if(maxMs > 0) {
            if(fromMs > 0 && !ignore.find(o => o == `trimFrom`)) trimValues.trimFrom = util.time(fromMs, null, { allowZero: true, allowMS: true }).timestamp;
            if(toMs > 0 && toMs < maxMs && !ignore.find(o => o == `trimTo`)) trimValues.trimTo = util.time(toMs, null, { allowZero: true, allowMS: true }).timestamp;
        }
    }

    if(convert) {
        convert = true;

        if(info.selectedConversion.key == `custom`) {
            node.querySelector(`#audioOptions`).childNodes.forEach(n => {
                if(n && n.placeholder && n.id && !ignore.find(o => o == n.id)) convertInfo[n.id] = n.value;
            });
    
            node.querySelector(`#videoOptions`).childNodes.forEach(n => {
                if(n && n.placeholder && n.id && !ignore.find(o => o == n.id)) convertInfo[n.id] = n.value;
            });
    
            if(config.advanced) node.querySelector(`#additional`).childNodes.forEach(n => {
                if(n && n.placeholder && n.id && !ignore.find(o => o == n.id)) convertInfo[n.id] = n.value;
            });
        } else if(info.selectedConversion.options) {
            convertInfo = Object.assign({}, info.selectedConversion.options);
        } else throw new Error(`Invalid conversion option -- not custom and doesn't have options obj`, info.selectedConversion)

        Object.assign(convertInfo, trimValues);
    } else if(!getConvertOnly && Object.keys(trimValues).length > 0) {
        convert = true;
        convertInfo = Object.assign({
            ext: null,
            forceSoftware: true,
            additionalOutputArgs: [`-c`, `copy`],
        }, trimValues);
    }

    console.log(`convert? ${convert}`, convertInfo);

    if(getConvertOnly) return convertInfo;

    let addMetadata = {};

    if(node.querySelector(`#metadataOptions`)) node.querySelector(`#metadataOptions`).querySelectorAll(`.btn`).forEach(m => {
        const active = m.getAttribute(`value`) == `true`;
        console.log(`${m.id}: ${active}`)
        addMetadata[m.id] = active
    });

    console.log(`addMetadata`, addMetadata);

    let addLanguage = {};

    if(node.querySelector(`#languageOptions`) && !node.querySelector(`#languageOptions`).classList.contains(`d-none`)) node.querySelector(`#languageOptions`).querySelectorAll(`.btn`).forEach(m => {
        const active = m.getAttribute(`value`) == `true`;
        console.log(`${m.id}: ${active}`)
        addLanguage[m.id] = active
    });

    const subDir = (node.querySelector(`#saveLocation`) ? node.querySelector(`#saveLocation`).value : null) || ``;
    const basedirEl = node.querySelector(`#basedir`);
    const customSaveDir = (
        (basedirEl && basedirEl.dataset && basedirEl.dataset.customSaveLocation)
        || (node.dataset && node.dataset.customSaveLocation)
        || ``
    ).trim();
    const resolveSelectedFilePath = () => {
        if(!customSaveDir) return subDir || null;
        const trimmedSub = `${subDir || ``}`.replace(/^[\\/]+|[\\/]+$/g, ``);
        if(!trimmedSub) return customSaveDir;
        const sep = customSaveDir.includes(`\\`) ? `\\` : `/`;
        return `${customSaveDir.replace(/[\\/]+$/, ``)}${sep}${trimmedSub.replace(/[\\/]+/g, sep)}`;
    };
    const resolvedFilePath = resolveSelectedFilePath();

    let value = null;

    if(info.entries) {
        value = {
            entries: info.entries.filter(e => !e.entries).map(e => Object.assign({}, {
                url: e.webpage_url || e.url,
                ext: convert ? null : formatConversionTextbox.value,
                convert: convert ? convertInfo : null,
                filePath: resolvedFilePath,
                addMetadata,
                info: Object.assign({}, info, e, { entries: null })
            }, overrideDownloadObj && typeof overrideDownloadObj == `object` ? overrideDownloadObj : {})),
            info,
        }
    } else {
        value = Object.assign({}, {
            url: info.webpage_url || info.url,
            ext: convert ? null : formatConversionTextbox.value,
            format: info.format_id || (info.formats && info.formats[0] ? info.formats[0].format_id : null),
            convert: convert ? convertInfo : null,
            filePath: resolvedFilePath,
            addMetadata,
            addLanguage,
            info: info
        }, overrideDownloadObj && typeof overrideDownloadObj == `object` ? overrideDownloadObj : {});
    };

    console.log(`value`, value);
    
    return value;
}