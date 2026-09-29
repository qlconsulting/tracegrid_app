import React from 'react';
import ReactECharts from 'echarts-for-react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
import Panel from './Panel';
const {
  FiMoreHorizontal,
  FiLayers
} = FiIcons;
const option = {
  grid: {
    left: 4,
    right: 4,
    top: 20,
    bottom: 20,
    containLabel: true
  },
  tooltip: {
    trigger: 'axis',
    backgroundColor: '#12121a',
    borderColor: '#30303d',
    textStyle: {
      color: '#fff'
    }
  },
  xAxis: {
    type: 'category',
    boundaryGap: false,
    data: ['0:00', '2:00', '4:00', '6:00', '8:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'],
    axisLabel: {
      color: '#686878',
      fontSize: 9,
      interval: 1
    },
    axisLine: {
      lineStyle: {
        color: '#272731'
      }
    },
    axisTick: {
      show: false
    }
  },
  yAxis: {
    type: 'value',
    splitNumber: 3,
    axisLabel: {
      color: '#686878',
      fontSize: 9
    },
    splitLine: {
      lineStyle: {
        color: '#202029',
        type: 'dashed'
      }
    }
  },
  series: [{
    type: 'line',
    smooth: true,
    showSymbol: false,
    data: [38, 54, 46, 92, 125, 116, 172, 158, 218, 192, 246, 281],
    lineStyle: {
      color: '#8b5cf6',
      width: 2
    },
    areaStyle: {
      color: {
        type: 'linear',
        x: 0,
        y: 0,
        x2: 0,
        y2: 1,
        colorStops: [{
          offset: 0,
          color: 'rgba(124,58,237,.42)'
        }, {
          offset: 1,
          color: 'rgba(124,58,237,0)'
        }]
      }
    }
  }]
};
function PerformanceAnalytics({
  series = [],
  connection = 'disconnected'
}) {
  const isLoading = connection === 'connecting';
  const hasData = connection === 'connected' && series.length > 0;
  const chartData = hasData ? series : [{
    time: '--',
    value: 0
  }];
  const chartOption = {
    ...option,
    xAxis: {
      ...option.xAxis,
      data: chartData.map(point => point.time)
    },
    yAxis: {
      ...option.yAxis,
      min: 0
    },
    series: [{
      ...option.series[0],
      data: chartData.map(point => point.value)
    }]
  };
  return <Panel title="Total Performance" eyebrow="24H COLLECTION" className="performance-panel" action={<button className="icon-button"><SafeIcon icon={FiMoreHorizontal} /></button>}>
      <div className="total-row">
        <div><strong>{isLoading ? '--' : '0'}</strong><span>items collected</span></div>
        <span className="up">{isLoading ? 'RESOLVING' : '--'}</span>
      </div>
      <div className="chart-zero-state">
        <ReactECharts option={chartOption} className="!h-[190px]" />
        {!hasData && <span>{isLoading ? 'Connecting telemetry...' : 'Waiting for data...'}</span>}
      </div>
      <div className="diversity">
        <div className="diversity-title">
          <span><SafeIcon icon={FiLayers} /> Source Diversity</span>
          <b>{isLoading ? '--' : '0%'}</b>
        </div>
        <div className="progress"><span className="!w-0" /></div>
        <div className="diversity-legend"><span>{isLoading ? 'Resolving sources...' : 'No active sources'}</span><span>Target 90%</span></div>
      </div>
    </Panel>;
}
export default PerformanceAnalytics;
