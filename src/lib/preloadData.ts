import type {
  BrandLogo,
  Committee,
  EventItem,
  GalleryItem,
  JoinQuestion,
  LeadershipItem,
  NewsItem,
  PartnerItem,
  ProjectItem,
  SiteStats,
  TrainingItem
} from '../types';

export interface PreloadBootstrapData {
  settings: Record<string, string>;
  committees: Committee[];
  marqueePartners: PartnerItem[];
  brandLogos: BrandLogo[];
  joinQuestions: JoinQuestion[];
  stats: SiteStats;
}

export interface PreloadHomeData {
  news: NewsItem[];
  events: EventItem[];
  trainings: TrainingItem[];
  projects: ProjectItem[];
  partners?: PartnerItem[];
  gallery: GalleryItem[];
  leadership?: LeadershipItem[];
}

export interface InitialPreloadSnapshot {
  rev?: number;
  bootstrap?: PreloadBootstrapData;
  home?: PreloadHomeData;
}

let cachedSnapshot: InitialPreloadSnapshot | null | undefined = undefined;

export function getInitialPreloadData(): InitialPreloadSnapshot | null {
  if (cachedSnapshot !== undefined) return cachedSnapshot;
  if (typeof document === 'undefined') {
    cachedSnapshot = null;
    return null;
  }
  try {
    const el = document.getElementById('sdg-preload-data');
    if (!el || !el.textContent) {
      cachedSnapshot = null;
      return null;
    }
    cachedSnapshot = JSON.parse(el.textContent) as InitialPreloadSnapshot;
    return cachedSnapshot;
  } catch {
    cachedSnapshot = null;
    return null;
  }
}
