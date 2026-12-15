import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary
} from '@vis.gl/react-google-maps';
import { ExternalLink, Layers, MapPin, Navigation } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { trackEvent } from '../lib/analytics';

interface ResolvedPlaceInfo {
  name: string;
  address: string;
  location: { lat: number; lng: number };
  googleMapsUri?: string;
}

const DEFAULT_VIEWPORT_CENTER = { lat: 30.0085, lng: 31.025 };

function isQuotaError(err: unknown): boolean {
  const raw = err instanceof Error ? `${err.name} ${err.message}` : String(err || '');
  const obj = err as { status?: string | number; code?: string | number } | null;
  const code = String(obj?.status ?? obj?.code ?? '');
  return (
    code === '429' ||
    code === 'RESOURCE_EXHAUSTED' ||
    code === 'OVER_QUERY_LIMIT' ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('OVER_QUERY_LIMIT') ||
    raw.includes('QuotaExceededError') ||
    raw.includes('429')
  );
}

const MapViewportContent: React.FC<{
  searchQuery: string;
  fallbackTitle: string;
  fallbackAddress: string;
  fallbackExternalUrl: string;
  mapType: 'roadmap' | 'hybrid';
  onResolvedPlace: (info: ResolvedPlaceInfo | null) => void;
}> = ({ searchQuery, fallbackTitle, fallbackAddress, fallbackExternalUrl, mapType, onResolvedPlace }) => {
  const { t } = useApp();
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const loadingStatus = useApiLoadingStatus();
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(true);
  const [placeInfo, setPlaceInfo] = useState<ResolvedPlaceInfo | null>(null);

  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const onResolvedRef = useRef(onResolvedPlace);
  onResolvedRef.current = onResolvedPlace;

  useEffect(() => {
    if (!placesLib || !searchQuery) return;
    const requestKey = searchQuery.trim();
    if (!requestKey || lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    const runLookup = async () => {
      try {
        const res = await placesLib.Place.searchByText({
          textQuery: requestKey,
          fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI'],
          region: 'eg',
          maxResultCount: 1
        });
        lastFetchedKeyRef.current = requestKey;
        if (cancelled) return;
        const first = res.places?.[0];
        if (first?.location) {
          const lat = typeof first.location.lat === 'function' ? first.location.lat() : Number(first.location.lat);
          const lng = typeof first.location.lng === 'function' ? first.location.lng() : Number(first.location.lng);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            const resolved: ResolvedPlaceInfo = {
              name: String(first.displayName || fallbackTitle),
              address: String(first.formattedAddress || fallbackAddress || ''),
              location: { lat, lng },
              googleMapsUri: first.googleMapsURI || fallbackExternalUrl
            };
            setPlaceInfo(resolved);
            onResolvedRef.current(resolved);
            return;
          }
        }
        onResolvedRef.current(null);
      } catch (err) {
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (!cancelled) {
          onResolvedRef.current(null);
        }
      } finally {
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
      }
    };

    if (!inFlightRef.current || inFlightRef.current.key !== requestKey) {
      inFlightRef.current = { key: requestKey, promise: runLookup() };
    }
    void inFlightRef.current.promise;

    return () => {
      cancelled = true;
    };
  }, [placesLib, searchQuery, fallbackTitle, fallbackAddress, fallbackExternalUrl]);

  useEffect(() => {
    if (map && placeInfo?.location) {
      map.panTo(placeInfo.location);
      map.setZoom(15);
    }
  }, [map, placeInfo]);

  useEffect(() => {
    if (map) {
      map.setMapTypeId(mapType);
    }
  }, [map, mapType]);

  const handleRecenter = useCallback(() => {
    if (!map) return;
    if (placeInfo?.location) {
      map.panTo(placeInfo.location);
      map.setZoom(15);
    } else {
      map.panTo(DEFAULT_VIEWPORT_CENTER);
      map.setZoom(12);
    }
    setInfoOpen(true);
  }, [map, placeInfo]);

  if (loadingStatus === APILoadingStatus.FAILED || loadingStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="h-[380px] sm:h-[420px] w-full flex flex-col items-center justify-center bg-slate-100 text-slate-600 p-6 text-center gap-3">
        <MapPin className="w-8 h-8 text-rose-600" />
        <p className="text-sm font-semibold text-slate-800">
          {t('تعذر تحميل الخريطة التفاعلية حاليًا', 'Interactive map is currently unavailable')}
        </p>
        {fallbackExternalUrl && (
          <a
            href={fallbackExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-xl hover:bg-rose-700"
          >
            <span>{t('فتح الموقع في خرائط جوجل', 'Open in Google Maps')}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full h-[380px] sm:h-[420px]">
      <GoogleMap
        defaultCenter={DEFAULT_VIEWPORT_CENTER}
        defaultZoom={12}
        mapId="DEMO_MAP_ID"
        gestureHandling="cooperative"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        {placeInfo?.location && (
          <AdvancedMarker
            ref={markerRef}
            position={placeInfo.location}
            title={placeInfo.name}
            onClick={() => setInfoOpen(true)}
          >
            <Pin background="#0a192f" borderColor="#d4af37" glyphColor="#ffffff" scale={1.15} />
          </AdvancedMarker>
        )}

        {infoOpen && marker && placeInfo && (
          <InfoWindow anchor={marker} maxWidth={280} onCloseClick={() => setInfoOpen(false)}>
            <div className="p-1 text-start space-y-1.5" dir="auto">
              <p className="text-sm font-bold text-slate-950">{placeInfo.name}</p>
              {placeInfo.address && <p className="text-xs text-slate-600 leading-relaxed">{placeInfo.address}</p>}
              {(placeInfo.googleMapsUri || fallbackExternalUrl) && (
                <a
                  href={placeInfo.googleMapsUri || fallbackExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline pt-1"
                >
                  <span>{t('فتح الاتجاهات في خرائط جوجل', 'Directions on Google Maps')}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </InfoWindow>
        )}
      </GoogleMap>

      {placeInfo?.location && (
        <button
          type="button"
          onClick={handleRecenter}
          className="absolute bottom-3 start-3 z-10 inline-flex items-center gap-1.5 px-3 py-2 bg-white/95 hover:bg-white text-slate-900 border border-slate-200 rounded-xl shadow-md text-xs font-semibold transition-colors"
        >
          <Navigation className="w-3.5 h-3.5 text-blue-700" />
          <span>{t('تركيز على المقر', 'Center Pin')}</span>
        </button>
      )}
    </div>
  );
};

export const InitiativeGoogleMap: React.FC<{
  locationUrl?: string;
  locationAddress?: string;
  titleAr?: string;
  titleEn?: string;
}> = ({ locationUrl = '', locationAddress = '', titleAr, titleEn }) => {
  const { lang, t, settings } = useApp();
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [resolvedPlace, setResolvedPlace] = useState<ResolvedPlaceInfo | null>(null);

  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const initiativeTitle = t(
    titleAr || settings.site_name_ar || 'مبادرة جيل رقمي آمن',
    titleEn || settings.site_name_en || 'Safe Digital Generation Initiative'
  );
  const queryText = (locationAddress || '').trim() || 'مبادرة جيل رقمي آمن 6 أكتوبر الجيزة مصر';

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-950 font-display truncate">
              {t('موقع المبادرة على الخريطة', 'Initiative Location on Google Maps')}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {resolvedPlace?.address || locationAddress || t('خريطة جوجل التفاعلية للمقر الرسمي', 'Interactive Google Map')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {apiKey && (
            <button
              type="button"
              onClick={() => setMapType((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 hover:border-blue-400 text-slate-700 rounded-xl transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-blue-700" />
              <span>{mapType === 'roadmap' ? t('عرض القمر الصناعي', 'Satellite View') : t('عرض الخريطة', 'Map View')}</span>
            </button>
          )}
          {(resolvedPlace?.googleMapsUri || locationUrl) && (
            <a
              href={resolvedPlace?.googleMapsUri || locationUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('outbound_click', { label: 'contact_google_maps_embed' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 text-white rounded-xl transition-colors"
            >
              <span>{t('فتح في خرائط جوجل', 'Open in Google Maps')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {apiKey ? (
        <APIProvider apiKey={apiKey} libraries={['marker', 'places']} language={lang === 'en' ? 'en' : 'ar'} region="EG">
          <MapViewportContent
            searchQuery={queryText}
            fallbackTitle={initiativeTitle}
            fallbackAddress={locationAddress}
            fallbackExternalUrl={locationUrl}
            mapType={mapType}
            onResolvedPlace={setResolvedPlace}
          />
        </APIProvider>
      ) : (
        <div className="h-[260px] w-full flex flex-col items-center justify-center bg-slate-50 text-slate-600 p-6 text-center gap-3">
          <MapPin className="w-8 h-8 text-rose-600" />
          <p className="text-sm font-semibold text-slate-800">{initiativeTitle}</p>
          {locationUrl && (
            <a
              href={locationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-xl hover:bg-rose-700"
            >
              <span>{t('فتح الموقع في خرائط جوجل', 'Open in Google Maps')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}
    </div>
  );
};
