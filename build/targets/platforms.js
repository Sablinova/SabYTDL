module.exports = {
    "win": {
        "icon": "res/packageIcons/icon-512x512.ico",
        "target": [
            {
                target: "nsis",
                arch: [
                    "x64",
                    "arm64"
                ]
            },
            {
                target: "zip",
                arch: "x64"
            }
        ]
    },
    "linux": {
        "icon": "res/packageIcons/icon-512x512.png",
        "category": "Utility",
        "target": [
            "AppImage",
            "tar.gz",
            "deb"
        ]
    },
    "mac": {
        "icon": "res/packageIcons/icon.icns",
        "category": "public.app-category.utilities",
        "target": [
            {
                target: "dmg",
                arch: [
                    "arm64",
                    "x64"
                ]
            }
        ]
    },
};
