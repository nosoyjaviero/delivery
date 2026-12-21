import { gql } from "@apollo/client";

export const GET_USER_PROFILE = gql`
        query{
          profile{
            _id
            name
            phone
            phoneIsVerified
            email
            emailIsVerified
            notificationToken
            isOrderNotification
            isOfferNotification
            addresses{
              _id
              label
              deliveryAddress
              details
              location{coordinates}
              selected
            }
            favourite
          }
        }`;

export const GET_USER_FAVOURITE = gql`
  query UserFavourite($latitude: Float, $longitude: Float) {
    userFavourite(latitude: $latitude, longitude: $longitude) {
      _id
      name
      isActive
      image
      logo
      slug
      shopType
      location {
        coordinates
      }
      deliveryTime
      minimumOrder
      isAvailable
      reviewCount
      reviewAverage
      categories {
        _id
        title
      }
    }
  }
`;
