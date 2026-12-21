// User favourite restaurants returned by the public preview query.

export interface IRestaurantCategory {
  _id?: string;
  title?: string;
}

export interface IFavouriteRestaurantItem {
  _id?: string;
  name?: string;
  isActive?: boolean;
  slug?: string;
  shopType?: string;
  image?: string;
  logo?: string;
  location?: {
    coordinates?: number[];
  };
  deliveryTime?: number;
  minimumOrder?: number;
  isAvailable?: boolean;
  reviewCount?: number;
  reviewAverage?: number;
  categories?: IRestaurantCategory[];
}

export interface IUserFavouriteQueryVariables {
  latitude?: number;
  longitude?: number;
}

export interface IUserFavouriteQueryResponse {
  userFavourite?: IFavouriteRestaurantItem[];
}

export interface IHeaderFavourite {
  title: string;
  showSeeAll?: boolean;
  onSeeAllClick?: () => void;
}

export interface IFavoriteCardProps {
  item: IFavouriteRestaurantItem;
}
