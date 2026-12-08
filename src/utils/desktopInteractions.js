// 仅桌面 WebView 的浏览器行为防护；网页预览保留浏览器自身的快捷键。
export function installDesktopInteractions(win, { enabled = () => false, recording = () => false, zoom = () => {} } = {}) {
  function keydown(event) {
    if (!enabled() || event.defaultPrevented || recording() || event.isComposing || event.keyCode === 229) return
    const key = event.key.toLowerCase()
    const mod = event.ctrlKey || event.metaKey
    const reload = key === 'f5' || (mod && key === 'r' && !event.altKey)
    const browserChrome = mod && !event.altKey && ['p', 'u', 'l'].includes(key)
    const browserZoom = mod && !event.altKey && !event.shiftKey && ['=', '+', '-', '0'].includes(key)
    if (reload || browserChrome || browserZoom) event.preventDefault()
  }
  function wheel(event) {
    if (!enabled() || event.defaultPrevented || !event.ctrlKey) return
    // 图谱有自己的锚点缩放；其余页面缩放只作用于文字，不缩放整个应用外壳。
    event.preventDefault()
    if (event.deltaY) zoom(event.deltaY < 0 ? 10 : -10)
  }
  function drop(event) {
    if (!enabled() || event.defaultPrevented) return
    // 阻止外部文件/URL把 WebView 导航离开应用。捕获不停止传播，原有文件树仍可接管。
    event.preventDefault()
  }
  win.addEventListener('keydown', keydown)
  win.addEventListener('wheel', wheel, { passive: false })
  win.addEventListener('dragover', drop)
  win.addEventListener('drop', drop)
  return () => {
    win.removeEventListener('keydown', keydown)
    win.removeEventListener('wheel', wheel)
    win.removeEventListener('dragover', drop)
    win.removeEventListener('drop', drop)
  }
}
