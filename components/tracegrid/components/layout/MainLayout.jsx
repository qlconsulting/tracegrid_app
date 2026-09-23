'use client';

import React from 'react';
import Sidebar from './Sidebar';
import { motion } from 'framer-motion';

const MainLayout = ({ children, userMenu }) => {
  return (
    <div className="flex h-screen w-full bg-navy-950 overflow-hidden">
      <Sidebar userMenu={userMenu} />
      <main className="flex-1 h-full overflow-y-auto overflow-x-hidden relative">
        <div className="absolute top-0 left-0 w-full h-32 bg-gradient-to-b from-cyan-500/5 to-transparent pointer-events-none" />
        <div className="p-6 md:p-8 max-w-7xl mx-auto min-h-full">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="h-full"
          >
            {children}
          </motion.div>
        </div>
      </main>
    </div>
  );
};

export default MainLayout;
