// 워드 파일에서 속성 태그가 놓여야 하는 차례(ECMA-376). 차례가 어긋나면 워드가 깨진 파일로 볼 수 있다
const w = (s) => s.trim().split(/\s+/).map((n) => (n.includes(':') ? n : 'w:' + n))
const side = 'top start left bottom end right insideH insideV'
const RPR = w(`ins del moveFrom moveTo rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath
  w14:glow w14:shadow w14:reflection w14:textOutline w14:textFill w14:scene3d w14:props3d w14:ligatures w14:numForm w14:numSpacing w14:stylisticSets w14:cntxtAlts rPrChange`)
export const ORDER = {
  'w:pPr': w('pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange'),
  'w:rPr': RPR,
  'w:numPr': w('ilvl numId numberingChange ins'),
  'w:pBdr': w('top left bottom right between bar'),
  'w:tblPr': w('tblStyle tblpPr tblOverlap bidiVisual tblStyleRowBandSize tblStyleColBandSize tblW jc tblCellSpacing tblInd tblBorders shd tblLayout tblCellMar tblLook tblCaption tblDescription tblPrChange'),
  'w:tblPrEx': w('tblW jc tblCellSpacing tblInd tblBorders shd tblLayout tblCellMar tblLook tblPrExChange'),
  'w:trPr': w('cnfStyle divId gridBefore gridAfter wBefore wAfter cantSplit trHeight tblHeader tblCellSpacing jc hidden ins del trPrChange'),
  'w:tcPr': w('cnfStyle tcW gridSpan hMerge vMerge tcBorders shd noWrap tcMar textDirection tcFitText vAlign hideMark headers cellIns cellDel cellMerge tcPrChange'),
  'w:tblBorders': w(side),
  'w:tcBorders': w(side + ' tl2br tr2bl'),
  'w:tblCellMar': w(side),
  'w:tcMar': w(side),
  'w:sectPr': w('headerReference footerReference footnotePr endnotePr type pgSz pgMar paperSrc pgBorders lnNumType pgNumType cols formProt vAlign noEndnote titlePg textDirection bidi rtlGutter docGrid printerSettings sectPrChange'),
  'w:pgBorders': w('top left bottom right'),
  'w:footnotePr': w('pos numFmt numStart numRestart footnote'),
  'w:endnotePr': w('pos numFmt numStart numRestart endnote'),
  'w:sdtPr': w('rPr alias tag id lock placeholder temporary showingPlcHdr dataBinding label tabIndex'),
  'w:abstractNum': w('nsid multiLevelType tmpl name styleLink numStyleLink lvl'),
  'w:lvl': w('start numFmt lvlRestart pStyle isLgl suff lvlText lvlPicBulletId legacy lvlJc pPr rPr'),
  'w:num': w('abstractNumId lvlOverride'),
  'w:style': w('name aliases basedOn next link autoRedefine hidden uiPriority semiHidden unhideWhenUsed qFormat locked personal personalCompose personalReply rsid pPr rPr tblPr trPr tcPr tblStylePr'),
  'w:tblStylePr': w('pPr rPr tblPr trPr tcPr'),
  'w:docDefaults': w('rPrDefault pPrDefault'),
  'w:rPrDefault': w('rPr'),
  'w:pPrDefault': w('pPr'),
  'w:settings': w(`writeProtection view zoom removePersonalInformation removeDateAndTime doNotDisplayPageBoundaries displayBackgroundShape printPostScriptOverText printFractionalCharacterWidth printFormsData embedTrueTypeFonts embedSystemFonts saveSubsetFonts saveFormsData mirrorMargins alignBordersAndEdges bordersDoNotSurroundHeader bordersDoNotSurroundFooter gutterAtTop hideSpellingErrors hideGrammaticalErrors activeWritingStyle proofState formsDesign attachedTemplate linkStyles stylePaneFormatFilter stylePaneSortMethod documentType mailMerge revisionView trackRevisions doNotTrackMoves doNotTrackFormatting documentProtection autoFormatOverride styleLockTheme styleLockQFSet defaultTabStop autoHyphenation consecutiveHyphenLimit hyphenationZone doNotHyphenateCaps showEnvelope summaryLength clickAndTypeStyle defaultTableStyle evenAndOddHeaders bookFoldRevPrinting bookFoldPrinting bookFoldPrintingSheets drawingGridHorizontalSpacing drawingGridVerticalSpacing displayHorizontalDrawingGridEvery displayVerticalDrawingGridEvery doNotUseMarginsForDrawingGridOrigin drawingGridHorizontalOrigin drawingGridVerticalOrigin doNotShadeFormData noPunctuationKerning characterSpacingControl printTwoOnOne strictFirstAndLastChars noLineBreaksAfter noLineBreaksBefore savePreviewPicture doNotValidateAgainstSchema saveInvalidXml ignoreMixedContent alwaysShowPlaceholderText doNotDemarcateInvalidXml saveXmlDataOnly useXSLTWhenSaving saveThroughXslt showXMLTags alwaysMergeEmptyNamespace updateFields hdrShapeDefaults footnotePr endnotePr compat docVars rsids m:mathPr attachedSchema themeFontLang clrSchemeMapping doNotIncludeSubdocsInStats doNotAutoCompressPictures forceUpgrade captions readModeInkLockDown smartTagType sl:schemaLibrary shapeDefaults doNotEmbedSmartTags decimalSymbol listSeparator`),
}
const at = Object.fromEntries(Object.entries(ORDER).map(([k, l]) => [k, new Map(l.map((n, i) => [n, i]))]))
// 모르는 것은 맨 뒤에(속성 바뀜 기록 …Change 는 언제나 끝이어야 하므로 그 앞에)
const rank = (m, n) => m.get(n) ?? (m.size - 0.5)
export const sorted = (n, list) => (at[n] ? list.map((e, i) => [rank(at[n], e.n), i, e]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[2]) : list)
