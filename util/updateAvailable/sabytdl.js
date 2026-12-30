module.exports = {
    name: `SabYTDL`,
    description: `The main SabYTDL application.`,
    check: () => require(`../../core/checkForUpdates`)(true)
};
