// PDF 의 [보기] [쪽 수정] [글자 수정] [표시]. 볼 때도 고칠 때도 같은 자리에 있다
export default function PdfTabs({ tab, onTab }) {
  return (
    <span className="tabs" role="tablist">
      {[['view', '보기'], ['pages', '쪽 수정'], ['text', '글자 수정'], ['mark', '표시']].map(([k, name]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { if (tab !== k) onTab(k) }}>{name}</button>)}
    </span>
  )
}
