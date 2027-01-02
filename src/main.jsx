import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import Phone from './휴대폰/Phone.jsx'
import { PHONE } from './휴대폰/phone.js'
import './style.css'

if (PHONE) document.documentElement.classList.add('on-phone')
createRoot(document.getElementById('root')).render(PHONE ? <Phone /> : <App />)
