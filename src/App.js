
import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import AdminPanel from './components/AdminPanel';

const App = () => {
  return (
    <Router>
      <Routes>
        {/* Main page */}
        <Route path="/" element={<AdminPanel />} />
      </Routes>
    </Router>
  );
};

export default App;
