module.exports = (api) => {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // react-native-worklets/plugin MUST be listed last. Reanimated 4 moved the
    // worklet transform into react-native-worklets; getting the order wrong
    // produces errors that read like unrelated JSI failures.
    plugins: ['react-native-worklets/plugin'],
  };
};
