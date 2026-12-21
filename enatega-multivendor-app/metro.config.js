const path = require('path')
const { getDefaultConfig } = require('@expo/metro-config')
const defaultConfig = getDefaultConfig(__dirname)
defaultConfig.resolver.sourceExts.push('cjs')
// defaultConfig.useWatchman = false
defaultConfig.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    platform === 'web' &&
    (moduleName === '@stripe/stripe-react-native' ||
      moduleName === 'react-native-webview')
  ) {
    return context.resolveRequest(
      context,
      path.resolve(__dirname, 'src/web/platform-shims.js'),
      platform
    )
  }

  if (moduleName === 'react-native-maps') {
    const mapModule =
      platform === 'web'
        ? path.resolve(__dirname, 'src/web/MapView.js')
        : path.resolve(__dirname, 'src/maps/MapView.native.js')
    return context.resolveRequest(
      context,
      mapModule,
      platform
    )
  }

  if (platform === 'web' && moduleName === 'react-native-pager-view') {
    return context.resolveRequest(
      context,
      path.resolve(__dirname, 'src/web/PagerView.js'),
      platform
    )
  }

  if (moduleName === 'react-async-hook') {
    return context.resolveRequest(
      context,
      path.resolve(__dirname, 'node_modules/react-async-hook/dist/index.js'),
      platform
    )
  }

  return context.resolveRequest(context, moduleName, platform)
}
module.exports = defaultConfig
