module.exports = {
    name: `yt-dlp bridge`,
    description: `Python bridge for faster yt-dlp startup in SabYTDL.`,
    check: (r, current) => new Promise(async (res, rej) => {
        const latestVersion = (r || (await require(`../fetchLatestVersion/pybridge`)() || {})).response;
        const currentVersion = current || (await require(`../currentVersion/pybridge`)(true));

        if(latestVersion) {
            const latestVersionName = latestVersion.tag_name

            if(currentVersion == latestVersionName) {
                return res(false)
            } else {
                return res(latestVersionName)
            }
        } else rej(`Failed retrieving info.`)
    })
}
