import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Admin from './Admin'
import Student from './Student'
import { Toasts } from './ui'
import './style.css'

createRoot(document.getElementById('root')).render(
  <BrowserRouter><Toasts /><Routes>
    <Route path="/" element={<Admin />} />
    <Route path="/quiz/:code" element={<Student />} />
  </Routes></BrowserRouter>)
