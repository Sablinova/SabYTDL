const { pickDirectory } = require(`../../../../util/nativePicker`);

module.exports = {
    type: `handle`,
    func: (_e, opt = {}) => pickDirectory(opt),
};