const fs = require('fs');

module.exports = (context) => new Promise(async res => {
    const scripts = fs.readdirSync(`./build/scripts/`).filter(f => f.endsWith(`.js`));

    for(const file of scripts) {
        console.log(`\n\n----------------- running script ${file}`);
        const mod = require(`./scripts/${file}`);
        if (typeof mod.beforePack === `function`) await mod.beforePack({ ...context });
    }

    res();
})