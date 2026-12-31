const { pickFiles } = require(`../../../../util/nativePicker`);

module.exports = {
    type: `handle`,
    func: (_e, opt = {}) => pickFiles(opt),
};