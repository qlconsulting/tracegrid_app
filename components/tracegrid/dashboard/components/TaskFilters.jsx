import React, { useState } from 'react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
import Panel from './Panel';
import { filters } from '../data/dashboardData';
const {
  FiSliders,
  FiCheck,
  FiChevronRight
} = FiIcons;
function TaskFilters() {
  const [active, setActive] = useState(new Set([0, 2, 4, 5]));
  const toggle = index => {
    setActive(current => {
      const next = new Set(current);
      next.has(index) ? next.delete(index) : next.add(index);
      return next;
    });
  };
  return <Panel title="Task & Engine Filters" eyebrow="CROSS-REFERENCE" className="filter-panel" action={<SafeIcon icon={FiSliders} className="header-icon" />}>
      <div className="filter-list">
        {filters.map((filter, index) => <button className={active.has(index) ? 'selected' : ''} key={filter} onClick={() => toggle(index)}>
            <span className="filter-check">{active.has(index) && <SafeIcon icon={FiCheck} />}</span>
            <span>{filter}</span>
            <SafeIcon icon={FiChevronRight} className="chevron" />
          </button>)}
      </div>
    </Panel>;
}
export default TaskFilters;
