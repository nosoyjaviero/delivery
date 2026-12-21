import React, { useEffect } from 'react'
import { Text, View } from 'react-native'

export function StripeProvider({ children }) {
  return <>{children}</>
}

export function CardField() {
  return (
    <View style={{ padding: 12 }}>
      <Text>El pago con tarjeta se debe completar desde la aplicacion movil.</Text>
    </View>
  )
}

export function useStripe() {
  return {
    createPaymentMethod: async() => ({
      error: {
        code: 'WEB_UNSUPPORTED',
        localizedMessage: 'El pago con tarjeta no esta disponible en el navegador.'
      }
    })
  }
}

export function WebView({ onLoad }) {
  useEffect(() => {
    onLoad?.()
  }, [onLoad])

  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
      <Text style={{ textAlign: 'center' }}>
        Esta vista externa solo esta disponible en la aplicacion movil.
      </Text>
    </View>
  )
}
