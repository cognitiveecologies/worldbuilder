import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBoards, useCreateBoard } from '../lib/hooks.ts';

export function BoardsIndex() {
  const { data: boards, isPending } = useBoards();
  const createBoard = useCreateBoard();
  const navigate = useNavigate();
  const [name, setName] = useState('');

  function create() {
    const trimmed = name.trim();
    if (!trimmed) return;
    createBoard.mutate({ name: trimmed }, { onSuccess: (board) => navigate(`/boards/${board.id}`) });
    setName('');
  }

  return (
    <div className="boards-index">
      <div className="boards-index__new">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); create(); } }}
          placeholder="new board name…"
        />
        <button onClick={create} disabled={!name.trim() || createBoard.isPending}>Create board</button>
      </div>

      {isPending && <p className="status">loading…</p>}
      {boards && boards.length === 0 && <p className="status">No boards yet — create one to start arranging nodes spatially.</p>}
      {boards && boards.length > 0 && (
        <ul className="boards-index__list">
          {boards.map((b) => (
            <li key={b.id}>
              <button className="boards-index__item" onClick={() => navigate(`/boards/${b.id}`)}>
                {b.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
