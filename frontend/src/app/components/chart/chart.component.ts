import {
  AfterViewInit,
  Component,
  Input,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Chart, ChartDataset } from 'chart.js';
import { BehaviorSubject } from 'rxjs';
import { Objects } from '../../tools/objects';
import { LiveChart } from '../../models/live-chart';
import { v4 as uuidv4 } from 'uuid';

@Component({
  selector: 'app-chart',
  templateUrl: './chart.component.html',
  styleUrls: ['./chart.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class ChartComponent implements AfterViewInit {
  private chartData: BehaviorSubject<LiveChart> =
    new BehaviorSubject<LiveChart>(ChartComponent.empty());
  protected chart?: Chart;
  protected chartId: string = 'chart-' + uuidv4();

  @Input() set data(chart: LiveChart | undefined) {
    if (!chart || Objects.isEqual(chart, this.chartData.getValue())) {
      return;
    }
    this.chartData.next(chart);
  }

  ngAfterViewInit(): void {
    this.chartData.subscribe((chartData) => {
      this.destroyChart();
      if (chartData) {
        setTimeout(() => this.createChart(chartData));
      }
    });
  }

  private destroyChart(): void {
    if (this.chart) {
      this.chart.destroy();
      this.chart = undefined;
    }
  }

  private createChart(chartData: LiveChart): void {
    const canvas = <HTMLCanvasElement>document.getElementById(this.chartId);
    this.chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: chartData.labels,
        datasets: chartData.datasets.map(
          (dataset) =>
            <ChartDataset>{
              type: dataset.type,
              label: dataset.label,
              data: dataset.data,
              backgroundColor: dataset.backgroundColor ?? dataset.color,
              borderColor: dataset.borderColor ?? dataset.color,
              borderWidth: dataset.borderWidth ?? 0.7,
              radius: dataset.radius ?? 1,
              hoverRadius: dataset.hoverRadius,
              grouped: dataset.grouped,
              categoryPercentage: dataset.categoryPercentage,
              barPercentage: dataset.barPercentage,
              fill: false,
            },
        ),
      },
      options: {
        layout: {
          padding: 5,
        },
        animation: {
          duration: 0,
        },
        interaction: {
          mode: 'index',
          intersect: false,
        },
        hover: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: {
            labels: {
              color: '#7da8b2',
              font: {
                size: chartData.legendFontSize,
              },
            },
          },
        },
        scales: {
          x: {
            ticks: {
              color: '#7da8b2',
            },
            grid: {
              color: '#3a5359',
            },
          },
          y: {
            ticks: {
              color: '#7da8b2',
            },
            grid: {
              color: '#3a5359',
            },
          },
        },
      },
    });
  }

  public static empty(): LiveChart {
    return {
      labels: [],
      datasets: [],
    };
  }
}
