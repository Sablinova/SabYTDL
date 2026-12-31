var parseRules = (rules) => {
    let str = ``;

    for(const key of Object.keys(rules)) {
        let thisStr = ``;

        for(const key2 of Object.keys(rules[key])) {
            thisStr += `${key2}: ${rules[key][key2]}; `;
        };

        str += `${key} { ${thisStr} }\n`;
    };

    return str
}

var theme = ({
    from=`auto`
}={}) => {
    if(typeof config != `object` || !config || !config.style) return;

    let lightMode = false;

    switch(config.style.theme) {
        case 2:
            lightMode = false;
            break;
        case 1:
            lightMode = true;
            break;
        default:
            lightMode = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)') && window.matchMedia('(prefers-color-scheme: dark)').matches) ? false : true;
            break;
    };

    console.log(`colors:`, usingColors, JSON.stringify(config.style.colors))
    if(from == `auto` && (usingLightMode == lightMode && usingFont == config.style.font && usingLogoColor == config.style.logoColors && usingColors == JSON.stringify(config.style.colors))) return;

    usingLightMode = lightMode;
    usingFont = config.style.font;
    usingLogoColor = config.style.logoColors;
    usingColors = JSON.stringify(config.style.colors);

    const styleElement = document.getElementById(`themeStyle`) || document.createElement(`style`);

    styleElement.id = `themeStyle`;

    const parseRGB = ({r,g,b}, a) => `rgb${a ? `a` : ``}(${r},${g},${b}${a ? `,${a}` : ``})`;
    
    //`rgb(${colorScheme.light.r}, ${colorScheme.light.g}, ${colorScheme.light.b})`
    const currentColor = typeof currentColorScheme == `object` ? currentColorScheme : ((typeof systemColors == `object` ? systemColors : [])[0]);
    console.log(`currentColor`, currentColor)
    const current = lightMode ? `dark` : `light`

    const newRules = {
        ".ez-navbar": {
            "background-color": `${lightMode ? `rgba(255,255,255,0.2)` : `rgba(5,9,18,0.74)`} !important`,
            "border-bottom": `${lightMode ? `1px solid rgba(0,0,0,0.08)` : `1px solid rgba(0,212,255,0.18)`}`,
            "color": `${lightMode ? `rgb(0,0,0)` : `rgb(242,248,255)`} !important`,
        },
        ".ez-bg": {
            "background-color": lightMode ? `rgb(245,245,245)` : `#070b16`,
            "background-image": lightMode ? `none` : `radial-gradient(ellipse 65% 55% at 50% 45%, rgba(0,110,200,0.16), transparent 72%), radial-gradient(ellipse 45% 35% at 20% 95%, rgba(0,212,255,0.12), transparent 70%), radial-gradient(ellipse 40% 35% at 85% 15%, rgba(30,123,255,0.12), transparent 70%)`,
        },
        ".ez-default": {
            "background-color": `${lightMode ? `rgb(0,0,0,0.05)` : `rgb(255,255,255,0.05)`} !important`,
            "color": `${lightMode ? `rgb(0,0,0)` : `rgb(255,255,255)`} !important`,
        },
        ".ez-defaultg2": {
            "background-color": `${lightMode ? `rgba(0,0,0,0.035)` : `rgba(13,23,44,0.52)`} !important`,
            "color": `${lightMode ? `rgb(0,0,0)` : `rgb(255,255,255)`} !important`,
        },
        ".ez-defaultop": {
            "background-color": `${lightMode ? `rgba(235,235,235,0.25)` : `rgba(8,14,28,0.68)`} !important`,
            "color": `${lightMode ? `rgb(0,0,0)` : `rgb(255,255,255)`} !important`,
        },
        ".ez-default2": {
            //"background-color": `${lightMode ? `rgba(0,0,0,0.85)` : `rgb(255,255,255,0.85)`} !important`,
            "background-color": `${lightMode ? `rgb(255,255,255,0.85)` : `rgba(255,255,255,0.05)`} !important`,
            "color": `${lightMode ? `rgb(0,0,0)` : `rgb(255,255,255)`} !important`,
        },
        ".ez-card": {
            "background-color": `${lightMode ? `rgba(255,255,255,0.25)` : `rgba(16,28,52,0.72)`} !important`,
            "border": `${lightMode ? `1px solid rgba(0,0,0,0.08)` : `1px solid rgba(0,212,255,0.22)`}`,
        },
        ".ez-card2": {
            "background-color": `${lightMode ? `rgba(150,150,150,0.25)` : `rgba(13,23,44,0.72)`} !important`,
            "border": `${lightMode ? `1px solid rgba(0,0,0,0.08)` : `1px solid rgba(0,212,255,0.20)`}`,
        },
        ".ez-ifc": {
            "color": `${lightMode ? `rgb(0,0,0)` : `rgb(255,255,255)`} !important`,
        },
        /*".ez-icon": {
            //"background-color": `${lightMode ? `rgb(0,0,0)` : `rgb(255,255,255)`} !important`,
            "background-color": `${lightMode ? `rgb(255,255,255)` : `rgb(0,0,0)`} !important`,
            "color": `${lightMode ? `rgb(0,0,0)` : `rgb(255,255,255)`} !important`,
        },*/
        ".ez-logo": {
            "fill": `${lightMode ? `black` : `white`} !important`
        },
        ".ez-logo-letter": {
            "fill": `${lightMode ? `black` : `white`} !important`
        },
        ".ez-logo-head": {
            "fill": `${lightMode ? `black` : `white`} !important`
        },
        ".ez-logo-tail": {
            "fill": `${lightMode ? `black` : `white`} !important`
        },
        "a": {
            "color": `${lightMode ? `rgba(0,0,0)` : `rgba(255,255,255)`} !important`,
        },
        ".ez-progressbg": {
            "background-color": `${lightMode ? `rgba(200, 200, 200, 0.35)` : `rgba(50, 50, 50, 0.35)`} !important`,
        },
        ".ez-text": {
            "color": `${lightMode ? `rgba(0,0,0,0.85)` : `rgba(255,255,255,0.85)`} !important`,
        },
    };

    // logo coloring
    if(config.style.logoColors && currentColor && lightMode) {
        Object.assign(newRules, {
            ".ez-logo-letter": {
                "fill": `${currentColor ? parseRGB(currentColor.dark) : `white`}`
            },
            ".ez-logo-tail": {
                "fill": `${currentColor ? parseRGB(currentColor.dark) : `white`}`
            },
        });
    } else if(config.style.logoColors) {
        Object.assign(newRules, {
            ".ez-logo": {
                "fill": `white`
            },
            ".ez-logo-letter": {
                "fill": `${currentColor ? parseRGB(currentColor.lighter) : `black`}`
            },
            ".ez-logo-tail": {
                "fill": `${currentColor ? parseRGB(currentColor.standard) : `white`}`,
                "filter": "grayscale(0.4)"
            },
            ".ez-logo-head": {
                "fill": `${currentColor ? parseRGB(currentColor.light) : `white`}`
            },
        });
    }

    const fonts = [`Alata`, `sans-serif`];

    if(config.style.font) fonts.unshift(config.style.font);

    console.log(`fonts`, fonts);

    newRules[`*`] = {
        "font-family": fonts.join(`, `),
    };
    newRules[`.sab-wordmark, .sab-wordmark span`] = {
        "font-family": `Orbitron, Alata, sans-serif !important`,
    };

    if(currentColor) {
        const applyColorScheme = (className, colorScheme) => {
            for(const type of [``, `-light`, `-dark`]) {
                const _c = colorScheme[type.slice(1) || current];
                const _lum = (0.299 * _c.r + 0.587 * _c.g + 0.114 * _c.b) / 255;
                newRules[`${className}` + type] = {
                    "background-color": `${parseRGB(_c)} !important`,
                    "color": `${_lum > 0.58 ? `rgb(5,14,28)` : `rgb(242,248,255)`} !important`,
                };
            }
        }

        applyColorScheme(`.ez-selected`, currentColor);

        if(typeof systemColors == `object` && typeof tabs == `object`) {
            for(const [ tab, { colorScheme } ] of Object.entries(tabs)) {
                const tabColor = systemColors[colorScheme];
                if(tabColor) applyColorScheme(`.ez-selected-${tab}`, tabColor);
            }
        };
    };

    for(const key of Object.keys(newRules).filter(k => k.startsWith(`.ez-`) && newRules[k]['background-color'])) {
        newRules[key + `-text`] = {
            "color": newRules[key]['background-color']
        }
    };

    const parsedNewRules = parseRules(newRules);

    if(styleElement.innerHTML != parsedNewRules) {
        styleElement.innerHTML = parseRules(newRules);
    
        console.log(`setting theme to ${lightMode ? `light` : `dark`}`, newRules)
    
        if(!document.getElementById(`themeStyle`)) document.head.appendChild(styleElement);
    
        for(const hook of themeHooks) hook({lightMode, colorScheme: currentColor, newRules});
    } else {
        console.log(`setting theme to ${lightMode ? `light` : `dark`}, except not really because it's already equivalent`)
    }
};

if(typeof themeHooks == `undefined`) {
    themeHooks = [];
    themeHook = (cb) => themeHooks.push(cb);
    usingLightMode = null;
    usingFont = null;
    usingLogoColor = null;
    usingColors = null;
    configuration.hook(theme);
}

theme();