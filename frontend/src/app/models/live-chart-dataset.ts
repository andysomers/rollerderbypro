export interface LiveChartDataset {
  label: string;
  data: (number | null)[];
  color: string;
  backgroundColor?: string;
  borderColor?: string;
  type?: 'line' | 'bar';
  borderWidth?: number;
  radius?: number;
  hoverRadius?: number;
  grouped?: boolean;
  categoryPercentage?: number;
  barPercentage?: number;
}
