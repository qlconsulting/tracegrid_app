import React, { memo, useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
import Panel from './Panel';
const {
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
    renderMode: 'richText',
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
    data: [],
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
    smooth: false,
    showSymbol: false,
    data: [],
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
const chartStyle = {
  height: 190,
  width: '100%'
};
function PerformanceAnalytics({
  series = [], total=0, sourceCount=0, sourceCategories=0,
  connection = 'disconnected'
}) {
  const isLoading = connection === 'connecting';
  const hasData = connection === 'connected' && series.some(point=>point.value>0);
  const chartOption = useMemo(() => {
    const chartData = hasData ? series : [{
      time: '--',
      value: 0
    }];
    return {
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
  }, [hasData, series]);
  return <Panel title="Total Performance" eyebrow="EVIDENCE COLLECTED · 24 UTC HOURS" className="performance-panel">
      <div className="total-row">
        <div><strong>{isLoading ? '--' : total.toLocaleString()}</strong><span>evidence records collected</span></div>
        <span className="up">{isLoading ? 'RESOLVING' : '--'}</span>
      </div>
      <div className="chart-zero-state">
        <ReactECharts option={chartOption} style={chartStyle} className="!h-[190px]" />
        {!hasData && <span>{isLoading ? 'Connecting telemetry...' : 'Waiting for data...'}</span>}
      </div>
      <div className="diversity">
        <div className="diversity-title">
          <span><SafeIcon icon={FiLayers} /> Source Diversity</span>
          <b>{isLoading ? '--' : sourceCount}</b>
        </div>
        <div className="diversity-legend"><span>{isLoading ? 'Resolving sources...' : `${sourceCount} distinct source URLs`}</span><span>{sourceCategories} recorded categories</span></div>
      </div>
    </Panel>;
}
export default memo(PerformanceAnalytics);
