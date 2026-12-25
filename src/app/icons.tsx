/** Ícones de linha, 16 px. */
const icon = (paths: string) => () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths} />
  </svg>
)

export const NewNoteIcon = icon('M9 2H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6zM9 2v4h4M8 8.5v3M6.5 10h3')
export const NewFolderIcon = icon('M2 12V4a1 1 0 0 1 1-1h3l1.5 2H13a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1zM8 7.5v3M6.5 9h3')
export const NewCanvasIcon = icon('M2.5 3h5v4h-5zM9.5 9h4v4h-4zM5 7v4h4.5')
export const SortIcon = icon('M4.5 3v10M2.5 11l2 2 2-2M9 4h5M9 8h4M9 12h2.5')
export const CollapseIcon = icon('M5 2.5 8 5.5l3-3M5 13.5l3-3 3 3M3 8h10')
export const TrashIcon = icon('M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v4.5M9.2 6.5v4.5')
export const MoreIcon = icon('M8 3.5v.01M8 8v.01M8 12.5v.01')
export const CloseIcon = icon('M4.5 4.5l7 7M11.5 4.5l-7 7')
export const PlusIcon = icon('M8 3.5v9M3.5 8h9')
export const BackIcon = icon('M13 8H3M7 4 3 8l4 4')
export const ForwardIcon = icon('M3 8h10M9 4l4 4-4 4')
export const LeftPanelIcon = icon('M3 3h10a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM6 3v10')
export const RightPanelIcon = icon('M3 3h10a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM10 3v10')
export const QuickIcon = icon('M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.6 10.6 14 14')
export const CommandIcon = icon('M3 4l4 4-4 4M8.5 12.5H13')
