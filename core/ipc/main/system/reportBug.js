module.exports = {
    type: `handle`,
    func: (_e, payload) => require(`../../../reportBug`).submitBugReport(payload),
};
