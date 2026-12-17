export type traffic_row = { name: string; count: number };

export type period_stats = {
  views: number;
  visitors: number;
  sessions: number;
  fresh: number;
  returning: number;
  signed_share: number;
};

export type traffic_report = {
  online: number;
  today: period_stats;
  week: period_stats;
  month: period_stats;
  series: { day: string; label: string; visitors: number; views: number }[];
  pages: traffic_row[];
  sources: traffic_row[];
  devices: { mobile: number; desktop: number };
  cities: traffic_row[];
  hours: number[];
};
