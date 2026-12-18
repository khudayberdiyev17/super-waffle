// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    rules: {
      // React Native <Text> renders quotes literally; this rule is for HTML JSX only.
      'react/no-unescaped-entities': 'off',
      // `useRef(new Animated.Value(0)).current` is the standard RN animation pattern.
      'react-hooks/refs': 'off',
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
]);
