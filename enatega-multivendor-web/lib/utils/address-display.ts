import type { IUserAddress } from "./interfaces/auth.interface";

const COORDINATE_ADDRESS_PATTERN =
  /^\s*\[?\s*[+-]?\d{1,3}(?:\.\d+)?\s*[,;]\s*[+-]?\d{1,3}(?:\.\d+)?\s*\]?\s*$/;

export function isCoordinateAddress(value: string | null | undefined) {
  return typeof value === "string" && COORDINATE_ADDRESS_PATTERN.test(value);
}

export function getAddressDisplayName(
  address:
    | Pick<IUserAddress, "deliveryAddress" | "details" | "label">
    | null
    | undefined,
  resolvedAddress?: string,
) {
  if (!address) return "";

  const deliveryAddress = address.deliveryAddress?.trim();
  if (deliveryAddress && !isCoordinateAddress(deliveryAddress)) {
    return deliveryAddress;
  }

  const details = address.details?.trim();
  if (resolvedAddress?.trim()) return resolvedAddress.trim();
  if (details && !isCoordinateAddress(details)) return details;
  return address.label;
}
