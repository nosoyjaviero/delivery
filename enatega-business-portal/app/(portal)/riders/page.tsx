"use client";

import CrudPage from "@/components/CrudPage";
import { portalApi } from "@/lib/api";

export default function RidersPage() {
  return (
    <CrudPage
      title="Repartidores"
      fields={[
        { name: "name", label: "Nombre" },
        { name: "identifier", label: "Identificador" },
        { name: "password", label: "Contraseña", createOnly: true },
        { name: "phone", label: "Teléfono" },
        { name: "vehicleType", label: "Vehículo" },
        { name: "isAvailable", label: "Disponible", type: "select", options: ["false", "true"] },
        { name: "latitude", label: "Latitud", type: "number", required: false },
        { name: "longitude", label: "Longitud", type: "number", required: false },
      ]}
      load={portalApi.riders}
      create={(input) => portalApi.createRider({
        name: input.name,
        identifier: input.identifier,
        password: input.password,
        phone: input.phone,
        vehicleType: input.vehicleType,
        isAvailable: input.isAvailable === "true",
        latitude: input.latitude ? Number(input.latitude) : undefined,
        longitude: input.longitude ? Number(input.longitude) : undefined,
      })}
      update={(id, input) => portalApi.updateRider(id, {
        name: input.name,
        identifier: input.identifier,
        phone: input.phone,
        vehicleType: input.vehicleType,
        isAvailable: input.isAvailable === "true",
        latitude: input.latitude ? Number(input.latitude) : undefined,
        longitude: input.longitude ? Number(input.longitude) : undefined,
      })}
    />
  );
}
