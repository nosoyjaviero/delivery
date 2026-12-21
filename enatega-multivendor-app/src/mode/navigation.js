import { APP_MODES } from './constants'

export const getModeHomeRoute = mode => (
  mode === APP_MODES.SINGLE
    ? { name: 'SVRoot', params: { screen: 'SVDiscovery' } }
    : { name: 'Main', params: { screen: 'Discovery' } }
)

export const navigateToModeHome = (navigation, mode) => {
  const route = getModeHomeRoute(mode)
  const nestedScreen = route.params.screen
  const routeNames = navigation.getState?.()?.routeNames ?? []

  if (routeNames.includes(nestedScreen)) {
    navigation.navigate(nestedScreen)
    return
  }

  navigation.navigate(route.name, route.params)
}

export const getModeProfileRoute = (mode, params) => (
  mode === APP_MODES.SINGLE
    ? { name: 'SVAccountProfile', params }
    : { name: 'Profile', params }
)

export const getModeProfileTabRoute = mode => (
  mode === APP_MODES.SINGLE
    ? { name: 'SVRoot', params: { screen: 'SVProfile' } }
    : { name: 'Main', params: { screen: 'Profile' } }
)
