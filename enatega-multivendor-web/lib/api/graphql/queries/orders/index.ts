import { gql } from "@apollo/client";

export const ORDERS = gql`
  query Orders($limit: Int) {
    orders(limit: $limit) {
      _id
      orderId
      restaurant {
        _id
        name
        slug
        image
        address
        location {
          coordinates
        }
      }
      deliveryAddress {
        _id
        location {
          coordinates
        }
        deliveryAddress
      }
      items {
        _id
        title
        description
        quantity
        image
        variation {
          _id
          id
          title
          price
          discounted
        }
        addons {
          _id
          options {
            _id
            title
            description
            price
          }
          title
          description
          quantityMinimum
          quantityMaximum
        }
      }
      user {
        _id
        name
        phone
      }
      rider {
        _id
        name
        phone
      }
      paymentMethod
      paidAmount
      orderAmount
      orderStatus
      paymentStatus
      tipping
      taxationAmount
      createdAt
      completionTime
      preparationTime
      isPickedUp
      deliveryCharges
      acceptedAt
      pickedAt
      deliveredAt
      cancelledAt
      assignedAt
      instructions
      eta {
        phase
        source
        readyAt
        estimatedArrivalAt
        windowStartAt
        windowEndAt
        distance
        calculatedAt
        lastLocationAt
      }
    }
  }
`;

export const GET_USERS_PAST_ORDERS = gql`
  query GetUsersPastOrders($page: Int!, $limit: Int!, $offset: Int!) {
    getUsersPastOrders(page: $page, limit: $limit, offset: $offset) {
      _id
      orderId
      restaurant {
        _id
        name
        slug
        image
        address
        location {
          coordinates
        }
      }
      deliveryAddress {
        _id
        location {
          coordinates
        }
        deliveryAddress
      }
      items {
        _id
        title
        description
        quantity
        image
        variation {
          _id
          id
          title
          price
          discounted
        }
        addons {
          _id
          options {
            _id
            title
            description
            price
          }
          title
          description
          quantityMinimum
          quantityMaximum
        }
      }
      user {
        _id
        name
        phone
      }
      rider {
        _id
        name
        phone
      }
      paymentMethod
      paidAmount
      orderAmount
      orderStatus
      paymentStatus
      tipping
      taxationAmount
      createdAt
      completionTime
      preparationTime
      isPickedUp
      deliveryCharges
      acceptedAt
      pickedAt
      deliveredAt
      cancelledAt
      assignedAt
      instructions
      eta {
        phase
        source
        readyAt
        estimatedArrivalAt
        windowStartAt
        windowEndAt
        distance
        calculatedAt
        lastLocationAt
      }
    }
  }
`;

export const GET_USERS_ACTIVE_ORDERS = gql`
  query GetUsersActiveOrders($page: Int!, $limit: Int!) {
    getUsersActiveOrders(page: $page, limit: $limit) {
      _id
      orderId
      restaurant {
        _id
        name
        slug
        image
        address
        location {
          coordinates
        }
      }
      deliveryAddress {
        _id
        location {
          coordinates
        }
        deliveryAddress
      }
      items {
        _id
        title
        description
        quantity
        image
        variation {
          _id
          id
          title
          price
          discounted
        }
        addons {
          _id
          options {
            _id
            title
            description
            price
          }
          title
          description
          quantityMinimum
          quantityMaximum
        }
      }
      user {
        _id
        name
        phone
      }
      rider {
        _id
        name
        phone
      }
      paymentMethod
      paidAmount
      orderAmount
      orderStatus
      paymentStatus
      tipping
      taxationAmount
      createdAt
      completionTime
      preparationTime
      isPickedUp
      deliveryCharges
      acceptedAt
      pickedAt
      deliveredAt
      cancelledAt
      assignedAt
      instructions
      eta {
        phase
        source
        readyAt
        estimatedArrivalAt
        windowStartAt
        windowEndAt
        distance
        calculatedAt
        lastLocationAt
      }
    }
  }
`;
