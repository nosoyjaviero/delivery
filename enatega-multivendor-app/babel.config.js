module.exports = function(api) {
  api.cache(true)
  const isProduction = process.env.NODE_ENV === 'production'
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      isProduction && ['transform-remove-console', { exclude: ['error'] }],
      '@babel/plugin-transform-class-static-block',
      'react-native-reanimated/plugin'
    ].filter(Boolean)
  }
}
