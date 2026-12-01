export default {
    '*.{js,ts,tsx}': ['oxlint --fix'],
    '*': ['oxfmt --no-error-on-unmatched-pattern'],
};
