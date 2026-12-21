import { useTranslations } from 'next-intl';
import { IExtendedOrder } from '@/lib/utils/interfaces';
import { IColumnConfig } from '@/lib/utils/interfaces/table.interface';

export const ORDER_SUPER_ADMIN_COLUMNS = (): IColumnConfig<IExtendedOrder>[] => {
  const t = useTranslations();

  return [
    {
      headerName: t('Order ID'),
      propertyName: 'orderId',
    },
    {
      headerName: t('Restaurant'),
      propertyName: 'restaurant.name',
    },
    {
      headerName: t('Customer'),
      propertyName: 'user.name',
    },
    {
      headerName: t('Rider'),
      propertyName: 'rider.name',
    },
    {
      headerName: t('Items'),
      propertyName: 'itemsTitle',
      body: (order) =>
        order.itemsTitle ??
        order.items
          .map((item) => item.title)
          .join(', ')
          .slice(0, 15) + '...',
    },
    {
      headerName: t('Payment'),
      propertyName: 'paymentMethod',
    },
    {
      headerName: t('Amount'),
      propertyName: 'orderAmount',
    },
    {
      headerName: t('Order Status'),
      propertyName: 'orderStatus',
    },
    {
      headerName: t('Created At'),
      propertyName: 'DateCreated',
      body: (order) =>
        order.DateCreated ??
        new Date(order.createdAt).toLocaleDateString(),
    },
    {
      headerName: t('Delivery Address'),
      propertyName: 'OrderdeliveryAddress',
      body: (order) =>
        order.OrderdeliveryAddress ??
        order.deliveryAddress.deliveryAddress,
    },
  ];
};
