import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./lib/auth";
import { Layout, Loading } from "./components/ui";
import Login from "./pages/Login";
import Home from "./pages/Home";
import Search from "./pages/Search";
import CardDetail from "./pages/CardDetail";
import Binder from "./pages/Binder";
import NewTrade from "./pages/NewTrade";
import Trades from "./pages/Trades";
import TradeDetail from "./pages/TradeDetail";
import Profile from "./pages/Profile";
import Trader from "./pages/Trader";
import Friends from "./pages/Friends";
import Events from "./pages/Events";
import BulkAdd from "./pages/BulkAdd";

function Gate() {
  const { session, loading } = useAuth();
  if (loading) return <Loading />;
  if (!session) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="search" element={<Search />} />
        <Route path="card/:id" element={<CardDetail />} />
        <Route path="binder" element={<Binder />} />
        <Route path="binder/bulk" element={<BulkAdd />} />
        <Route path="trade/new/:userId" element={<NewTrade />} />
        <Route path="trades" element={<Trades />} />
        <Route path="trades/:id" element={<TradeDetail />} />
        <Route path="profile" element={<Profile />} />
        <Route path="u/:id" element={<Trader />} />
        <Route path="friends" element={<Friends />} />
        <Route path="events" element={<Events />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider><Gate /></AuthProvider>
    </BrowserRouter>
  );
}
