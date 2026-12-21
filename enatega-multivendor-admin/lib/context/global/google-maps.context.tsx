'use client';

import { createContext } from 'react';
import { IGoogleMapsContext } from '../../utils/interfaces';

export const GoogleMapsContext = createContext<IGoogleMapsContext>(
  { isLoaded: true }
);
