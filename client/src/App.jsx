import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import Layout from './components/Layout';
import { PageLoader } from './components/ui';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Browse from './pages/Browse';
import ListingDetail from './pages/ListingDetail';
import FarmerHome from './pages/FarmerHome';
import FarmerListings from './pages/FarmerListings';
import NewListing from './pages/NewListing';
import FarmerDemands from './pages/FarmerDemands';
import BuyerDemands from './pages/BuyerDemands';
import Orders from './pages/Orders';
import OrderDetail from './pages/OrderDetail';
import Mandi from './pages/Mandi';
import Profile from './pages/Profile';
import Admin from './pages/Admin';

function Guard({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (user?.role === 'farmer') return <Navigate to="/farmer" replace />;
  if (user?.role === 'buyer') return <Navigate to="/browse" replace />;
  if (user?.role === 'admin') return <Navigate to="/admin" replace />;
  return <Landing />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/browse" element={<Browse />} />
        <Route path="/listing/:id" element={<ListingDetail />} />
        <Route path="/mandi" element={<Mandi />} />
        <Route path="/farmer" element={<Guard roles={['farmer']}><FarmerHome /></Guard>} />
        <Route path="/farmer/listings" element={<Guard roles={['farmer']}><FarmerListings /></Guard>} />
        <Route path="/farmer/new" element={<Guard roles={['farmer']}><NewListing /></Guard>} />
        <Route path="/farmer/demands" element={<Guard roles={['farmer']}><FarmerDemands /></Guard>} />
        <Route path="/buyer/demands" element={<Guard roles={['buyer']}><BuyerDemands /></Guard>} />
        <Route path="/orders" element={<Guard><Orders /></Guard>} />
        <Route path="/orders/:id" element={<Guard><OrderDetail /></Guard>} />
        <Route path="/profile" element={<Guard><Profile /></Guard>} />
        <Route path="/admin" element={<Guard roles={['admin']}><Admin /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
