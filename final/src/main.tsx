import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Starts the React app inside the page's #root element.
createRoot(document.getElementById('root')!).render(<App />);
