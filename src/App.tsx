import { NavLink, Route, Routes } from 'react-router-dom';
import { QuickCapture } from './components/QuickCapture.tsx';
import { AskPage } from './views/AskPage.tsx';
import { BoardPage } from './views/BoardPage.tsx';
import { BoardsIndex } from './views/BoardsIndex.tsx';
import { GraphPage } from './views/GraphPage.tsx';
import { ImagesPage } from './views/ImagesPage.tsx';
import { ImportPage } from './views/ImportPage.tsx';
import { MapPage } from './views/MapPage.tsx';
import { NodePage } from './views/NodePage.tsx';
import { NodesTable } from './views/NodesTable.tsx';
import { ProgressPage } from './views/ProgressPage.tsx';
import { TimelinePage } from './views/TimelinePage.tsx';

export function App() {
  return (
    <div className="page">
      <header className="page__header">
        <nav className="page__nav">
          <NavLink to="/" end className="page__brand">World Builder</NavLink>
          <NavLink to="/" end>Notes</NavLink>
          <NavLink to="/boards">Boards</NavLink>
          <NavLink to="/graph">Graph</NavLink>
          <NavLink to="/timeline">Timeline</NavLink>
          <NavLink to="/map">Map</NavLink>
          <NavLink to="/library">Images</NavLink>
          <NavLink to="/import">Import</NavLink>
          <NavLink to="/ask">Ask</NavLink>
          <NavLink to="/progress">Progress</NavLink>
        </nav>
      </header>
      <main className="page__body">
        <Routes>
          <Route path="/" element={<NodesTable />} />
          <Route path="/nodes/:id" element={<NodePage />} />
          <Route path="/boards" element={<BoardsIndex />} />
          <Route path="/boards/:id" element={<BoardPage />} />
          <Route path="/graph" element={<GraphPage />} />
          <Route path="/timeline" element={<TimelinePage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/library" element={<ImagesPage />} />
          <Route path="/import" element={<ImportPage />} />
          <Route path="/ask" element={<AskPage />} />
          <Route path="/progress" element={<ProgressPage />} />
        </Routes>
      </main>
      <QuickCapture />
    </div>
  );
}
