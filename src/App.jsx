import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';
import Dashboard from './pages/Dashboard';
import Properties from './pages/Properties';
import Issues from './pages/Issues';

import TenantDetails from './pages/TenantDetails';
import Documents from './pages/Documents';
import Costs from './pages/Costs';
import People from './pages/People';
import Rentals from './pages/Rentals';
import Settings, { UserPreferences } from './pages/Settings';
import Exposes from './pages/Exposes';
import UtilityStatements from './pages/UtilityStatements';
import { DataProvider } from './context/DataContext';
import { PrivacyProvider } from './context/PrivacyContext';


function App() {
  return (
    <DataProvider>
      <BrowserRouter>
        <PrivacyProvider>
        <UserPreferences />
        <Routes>
          <Route path="/" element={<MainLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="properties" element={<Properties />} />
            <Route path="properties/:id" element={<Properties />} />
            <Route path="settings" element={<Settings />} />
            <Route path="buildings" element={<Properties />} />
            <Route path="buildings/:id" element={<Properties />} />
            <Route path="buildings/:id/statements" element={<UtilityStatements />} />
            <Route path="properties/:id/exposes" element={<Exposes />} />
            <Route path="issues" element={<Issues />} />
            <Route path="tenants" element={<Navigate to="/contacts?filter=tenants" replace />} />
            <Route path="tenants/:id" element={<TenantDetails />} />
            <Route path="documents" element={<Documents />} />
            <Route path="costs" element={<Costs />} />
            <Route path="contacts" element={<People />} />
            <Route path="rentals" element={<Rentals />} />
            <Route path="rentals/:id" element={<Rentals />} />
          </Route>
        </Routes>
        </PrivacyProvider>
      </BrowserRouter>
    </DataProvider>
  );
}

export default App;
