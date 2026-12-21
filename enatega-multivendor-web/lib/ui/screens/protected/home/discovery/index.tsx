"use client";
import {
  DiscoveryBannerSection,
  RestaurantsNearYou,
  MostOrderedRestaurants,
  GroceryList,
  TopGroceryPicks,
  TopRatedVendors,
  PopularRestaurants,
  PopularStores,
  OrderItAgain,
  CommingSoonScreen,
} from "@/lib/ui/screen-components/protected/home";
// ui componnet
import CuisinesSection from "@/lib/ui/useable-components/cuisines-section";
// hooks
import useGetCuisines from "@/lib/hooks/useGetCuisines";
import useNearByRestaurantsPreview from "@/lib/hooks/useNearByRestaurantsPreview";
import useMostOrderedRestaurants from "@/lib/hooks/useMostOrderedRestaurants";
import ShopTypes from "@/lib/ui/screen-components/protected/home/discovery/shop-types";
import { useAppMode } from "@/lib/mode";
import SingleVendorDiscovery from "@/lib/ui/single-vendor/Discovery";
import { useTranslations } from "next-intl";
import MultiVendorActiveOrderCard from "./multi-vendor-active-order-card";
import TaxiHomeCard from "./taxi-home-card";

export default function DiscoveryScreen() {
  const { isSingleVendor } = useAppMode();
  return isSingleVendor ? <SingleVendorDiscovery /> : <MultiVendorDiscovery />;
}

function MultiVendorDiscovery() {
  const t = useTranslations();
  const { restaurantCuisinesData, groceryCuisinesData, queryData:cuisinesQueryData, error, loading } =
    useGetCuisines();

  // Single fetch for ALL most-ordered sections (most-ordered, popular
  // restaurants, popular stores, top grocery picks). Previously each of those
  // sections called useMostOrderedRestaurants with a different limit/shopType,
  // firing 4 separate network requests per Discovery load. We now fetch once
  // (no shopType, larger limit) and split client-side.
  const {
    queryData,
    restaurantsData: mostOrderedRestaurants,
    groceriesData: mostOrderedGroceries,
    loading: mostOrderedLoading,
    error: mostorderedError,
  } = useMostOrderedRestaurants(true, 1, 15);

  const {
    loading: restaurantsLoading,
    queryData: restaurantsNearYou,
    restaurantsData,
    groceriesData,
    error: restaurantsError,
  } = useNearByRestaurantsPreview(true, 1, 6);

  // Show loader/skeleton while fetching
  // if (loading && restaurantsLoading) {
  //   return (
  //     <>
  //       <DiscoveryBannerSection />
  //       <OrderItAgain />
  //       <ShopTypes />
  //       <MostOrderedRestaurants
  //         data={queryData}
  //         loading={mostOrderedLoading}
  //         error={!!mostorderedError}
  //       />
  //       <CuisinesSection
  //         title="Restaurant-cuisines"
  //         data={restaurantCuisinesData}
  //         loading={loading || restaurantsLoading}
  //         error={!!error}
  //       />
  //       <RestaurantsNearYou
  //         data={restaurantsNearYou}
  //         loading={restaurantsLoading}
  //         error={!!restaurantsError}
  //       />
  //       <CuisinesSection
  //         title="Grocery-cuisines"
  //         data={groceryCuisinesData}
  //         loading={loading || restaurantsLoading}
  //         error={!!error}
  //       />
  //       <GroceryList
  //         data={groceriesData}
  //         loading={restaurantsLoading}
  //         error={!!restaurantsError}
  //       />
  //       <TopGroceryPicks
  //       // // data={MostOrderedRestaurantsGroceryData}
  //       // loading={mostOrderedLoading}
  //       // error={!!mostorderedError}
  //       />
  //       <TopRatedVendors />
  //       <PopularRestaurants />
  //       <PopularStores />
  //     </>
  //   );
  // }

  // // Show ComingSoon only after loading is complete and data is confirmed empty
  const hasDiscoveryError = Boolean(error || restaurantsError || mostorderedError);

  if (
    restaurantsData.length === 0 &&
    groceriesData.length === 0 &&
    restaurantsNearYou.length === 0 &&
    queryData.length === 0 &&
    cuisinesQueryData?.length === 0 &&
    !hasDiscoveryError &&
    !loading &&
    !restaurantsLoading
  ) {
    return (
      <>
        <MultiVendorActiveOrderCard />
        <CommingSoonScreen />
      </>
    );
  }

  return (
    <>
      {hasDiscoveryError && (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
        >
          {t("something_went_wrong_please_try_again")}
        </p>
      )}
      <DiscoveryBannerSection />
      <MultiVendorActiveOrderCard />
      <TaxiHomeCard />
      <OrderItAgain />
      <ShopTypes />
      <MostOrderedRestaurants
        data={queryData}
        loading={mostOrderedLoading}
        error={!!mostorderedError}
      />
      <CuisinesSection
        title="Restaurant-cuisines"
        data={restaurantCuisinesData}
        loading={loading}
        error={!!error}
      />
      <RestaurantsNearYou
        data={restaurantsNearYou}
        loading={restaurantsLoading}
        error={!!restaurantsError}
      />
      <CuisinesSection
        title="Grocery-cuisines"
        data={groceryCuisinesData}
        loading={loading}
        error={!!error}
      />
      <GroceryList
        data={groceriesData}
        loading={restaurantsLoading}
        error={!!restaurantsError}
      />
      <TopGroceryPicks
        data={mostOrderedGroceries}
        loading={mostOrderedLoading}
        error={!!mostorderedError}
      />
      <TopRatedVendors />
      <PopularRestaurants
        data={mostOrderedRestaurants}
        loading={mostOrderedLoading}
        error={!!mostorderedError}
      />
      <PopularStores
        data={mostOrderedGroceries}
        loading={mostOrderedLoading}
        error={!!mostorderedError}
      />
    </>
  );
}
