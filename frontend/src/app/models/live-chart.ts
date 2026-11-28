import {LiveChartDataset} from "./live-chart-dataset";

export interface LiveChart {
  labels: string[];
  datasets: LiveChartDataset[];
  legendFontSize?: number;
}
