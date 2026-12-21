// orders.vendor.row.skeleton.ts
import React from 'react';
import { Skeleton } from 'primereact/skeleton';

interface OrderTableSkeletonProps {
  rowCount: number;
}

const createSkeletonRow = (index: number) => ({
  _id: `skeleton-${index}`,
  orderId: <Skeleton key={`orderId-${index}`} width="100%" height="1.5rem" />,
  itemsTitle: <Skeleton key={`itemsTitle-${index}`} width="100%" height="1.5rem" />,
  paymentMethod: <Skeleton key={`paymentMethod-${index}`} width="100%" height="1.5rem" />,
  orderStatus: <Skeleton key={`orderStatus-${index}`} width="100%" height="1.5rem" />,
  DateCreated: <Skeleton key={`dateCreated-${index}`} width="100%" height="1.5rem" />,
  OrderdeliveryAddress: <Skeleton key={`address-${index}`} width="100%" height="1.5rem" />,
});

const OrderTableSkeleton = ({ rowCount }: OrderTableSkeletonProps) =>
  Array(rowCount)
    .fill(null)
    .map((_, index) => createSkeletonRow(index));

export default OrderTableSkeleton;
