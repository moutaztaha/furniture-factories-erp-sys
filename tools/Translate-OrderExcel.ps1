<#
.SYNOPSIS
    Auto-translates Arabic cells in production order Excel files using Excel TRANSLATE() function.
    Supports both "Standard" and "Unified B4" Excel templates.

.PARAMETER Path
    Path to the Excel file (.xlsx) or a folder containing .xlsx files.

.EXAMPLE
    .\Translate-OrderExcel.ps1 -Path "C:\Orders\order875.xlsx"
    .\Translate-OrderExcel.ps1 -Path "C:\Orders\New folder\875"
#>

param(
    [Parameter(Mandatory=$true)]
    [string]$Path
)

# --- Resolve file list ---
$files = @()
if (Test-Path $Path -PathType Container) {
    $files = Get-ChildItem -Path $Path -Filter "*.xlsx" -File
    if ($files.Count -eq 0) {
        Write-Host "[ERROR] No .xlsx files found in: $Path" -ForegroundColor Red
        exit 1
    }
    Write-Host "[INFO] Found $($files.Count) Excel file(s) in folder" -ForegroundColor Cyan
} elseif (Test-Path $Path -PathType Leaf) {
    $files = @(Get-Item $Path)
} else {
    Write-Host "[ERROR] Path not found: $Path" -ForegroundColor Red
    exit 1
}

# --- Start Excel COM ---
Write-Host "`n[START] Starting Excel..." -ForegroundColor Yellow
$excel = New-Object -ComObject Excel.Application
$excel.Visible = $true
$excel.DisplayAlerts = $false
$excel.ScreenUpdating = $true

# COM calls can fail with RPC_E_CALL_REJECTED when Excel is busy. Retry with backoff.
function Invoke-WithRetry($ScriptBlock, $MaxRetries = 3) {
    for ($attempt = 1; $attempt -le $MaxRetries; $attempt++) {
        try {
            return (& $ScriptBlock)
        } catch {
            if ($attempt -eq $MaxRetries) { throw }
            Start-Sleep -Milliseconds (500 * $attempt)
        }
    }
}

function Has-Arabic($text) {
    if (-not $text) { return $false }
    foreach ($ch in $text.ToCharArray()) {
        $code = [int]$ch
        if ($code -ge 0x0600 -and $code -le 0x06FF) { return $true }
    }
    return $false
}

function Get-ColLetter($colIndex) {
    $colIndex = [int]$colIndex
    $colIndex++
    $letter = ""
    while ($colIndex -gt 0) {
        $colIndex--
        $rem = [int]($colIndex % 26)
        $letter = [char](65 + $rem) + $letter
        $colIndex = [int][math]::Floor($colIndex / 26)
    }
    return $letter
}

# --- Process each file ---
foreach ($file in $files) {
    $filePath = $file.FullName
    $dir = Split-Path $filePath
    $baseName = [IO.Path]::GetFileNameWithoutExtension($filePath)
    $outPath = Join-Path $dir "$($baseName)_translated.xlsx"

    Write-Host "`n============================================" -ForegroundColor DarkGray
    Write-Host "[FILE] Processing: $($file.Name)" -ForegroundColor White

    try {
        $wb = $excel.Workbooks.Open($filePath)
        $ws = $wb.Sheets.Item(1)
        $sheetName = $ws.Name
        $usedRows = $ws.UsedRange.Rows.Count
        $usedCols = $ws.UsedRange.Columns.Count

        Start-Sleep -Seconds 2  # Let Excel finish loading the workbook

        Write-Host "   Sheet: $sheetName | Rows: $usedRows | Cols: $usedCols" -ForegroundColor DarkGray

        # --- Detect template type ---
        # Strategy: scan first 15 rows. If we find a row where multiple cells
        # have Arabic text AND at least one looks like a description/item header,
        # treat it as Unified B4. Otherwise treat as Standard.
        $isUnified = $false
        $headerRowIndex = -1
        $descCol = -1; $colorCol = -1; $notesCol = -1
        $standardHeaderRow = -1

        # Check if sheet name has Arabic = strong Unified signal
        if (Has-Arabic $sheetName) { $isUnified = $true }

        for ($r = 1; $r -le [Math]::Min($usedRows, 15); $r++) {
            $arabicCellCount = 0
            $cellTexts = @{}

            for ($c = 1; $c -le [Math]::Min($usedCols, 20); $c++) {
                $cellText = Invoke-WithRetry { $ws.Cells.Item($r, $c).Text }
                $cellText = ("" + $cellText).Trim()
                $cellTexts[$c] = $cellText
                if (Has-Arabic $cellText) { $arabicCellCount++ }
            }

            # If row has 3+ Arabic cells, likely a Unified B4 header row
            if ($arabicCellCount -ge 3) {
                # Look for description/item column
                foreach ($c in $cellTexts.Keys) {
                    $t = $cellTexts[$c]
                    if (-not (Has-Arabic $t)) { continue }
                    $len = $t.Length

                    # Short Arabic header cells (2-10 chars) are likely column headers
                    if ($len -ge 1 -and $len -le 15) {
                        # Check if this might be the header row by testing presence of
                        # multiple short Arabic cells (typical of unified template headers)
                        if ($descCol -eq -1 -and $len -ge 2) {
                            # First Arabic header cell = likely description
                            $descCol = $c
                        }
                    }
                }

                if ($descCol -gt 0 -and $arabicCellCount -ge 3) {
                    $isUnified = $true
                    $headerRowIndex = $r

                    # Map columns in order: the first Arabic cell (skipping col 1/#)
                    # is Description, then find Color and Notes among remaining Arabic cells
                    $descCol = -1; $colorCol = -1; $notesCol = -1
                    $arabicCols = @()
                    foreach ($c in ($cellTexts.Keys | Sort-Object)) {
                        $t = $cellTexts[$c]
                        if ((Has-Arabic $t) -and $t.Length -ge 2 -and $t.Length -le 20) {
                            $arabicCols += $c
                        }
                    }

                    # First Arabic header = Description
                    if ($arabicCols.Count -ge 1) { $descCol = $arabicCols[0] }
                    # Find Color and Notes among remaining (typically later columns)
                    for ($ai = 1; $ai -lt $arabicCols.Count; $ai++) {
                        $ac = $arabicCols[$ai]
                        # Skip numeric columns (length/width/height/qty are between desc and color)
                        if ($ac -le $descCol + 1) { continue }
                        if ($colorCol -eq -1) { $colorCol = $ac }
                        elseif ($notesCol -eq -1) { $notesCol = $ac }
                    }
                    break
                }
            }

            # Standard header: row with Arabic header text in specific columns
            $rowText = ($cellTexts.Values -join " ")
            if ((Has-Arabic $rowText) -and $arabicCellCount -le 2 -and $usedCols -ge 15) {
                $standardHeaderRow = $r
            }
        }

        # --- Determine columns to translate ---
        $insertStart = $usedCols + 2

        if ($isUnified) {
            # Unified B4: find ALL columns that have Arabic data and translate them.
            Write-Host "   [OK] Detected: Unified B4 template" -ForegroundColor Green
            $startRow = 1
            $colsToTranslate = @()

            for ($c = 1; $c -le $usedCols; $c++) {
                $hasAr = $false
                for ($r = 1; $r -le [Math]::Min($usedRows, 30); $r++) {
                    $val = Invoke-WithRetry { $ws.Cells.Item($r, $c).Text }
                    if (Has-Arabic ("" + $val)) { $hasAr = $true; break }
                }
                if ($hasAr) {
                    $colsToTranslate += @{Name="Col${c}_EN"; SourceCol=$c}
                    Write-Host "   [DEBUG] Column $c has Arabic text" -ForegroundColor DarkGray
                }
            }

        } else {
            Write-Host "   [OK] Detected: Standard template" -ForegroundColor Green
            if ($standardHeaderRow -gt 0) {
                $startRow = $standardHeaderRow + 1
            } else {
                $startRow = 9
            }

            # Standard: Description=H(8), Color=C(3), Notes=A(1)
            $colsToTranslate = @(
                @{Name="Description_EN"; SourceCol=8},
                @{Name="Color_EN"; SourceCol=3},
                @{Name="Notes_EN"; SourceCol=1}
            )
        }

        if ($colsToTranslate.Count -eq 0) {
            Write-Host "   [WARN] No translatable columns found, skipping..." -ForegroundColor Yellow
            $wb.Close($false)
            continue
        }

        # --- Write header labels ---
        $targetCols = @()
        for ($i = 0; $i -lt $colsToTranslate.Count; $i++) {
            $targetCol = $insertStart + $i
            $targetCols += $targetCol
            $ws.Cells.Item(1, $targetCol).Value2 = $colsToTranslate[$i].Name
            $ws.Cells.Item(1, $targetCol).Font.Bold = $true
            $ws.Cells.Item(1, $targetCol).Interior.Color = 65535
        }

        # --- Insert TRANSLATE formulas ---
        $formulaCount = 0
        $endRow = $usedRows
        $translateFailed = $false

        for ($r = $startRow; $r -le $endRow; $r++) {
            if ($translateFailed) { break }
            for ($i = 0; $i -lt $colsToTranslate.Count; $i++) {
                $srcCol = $colsToTranslate[$i].SourceCol
                $tgtCol = $targetCols[$i]
                $srcValue = Invoke-WithRetry { $ws.Cells.Item($r, $srcCol).Text }

                if (Has-Arabic $srcValue) {
                    $srcLetter = Get-ColLetter ($srcCol - 1)
                    $formula = "=TRANSLATE($($srcLetter)$r,""ar"",""en"")"
                    try {
                        Invoke-WithRetry { $ws.Cells.Item($r, $tgtCol).Formula = $formula }
                        $formulaCount++
                    } catch {
                        Write-Host "   [WARN] TRANSLATE() not available in this Excel version" -ForegroundColor Yellow
                        $translateFailed = $true
                        break
                    }
                }
            }
        }

        if ($formulaCount -eq 0) {
            Write-Host "   [INFO] No Arabic cells found to translate" -ForegroundColor DarkGray
            $wb.Close($false)
            continue
        }

        Write-Host "   [OK] Inserted $formulaCount TRANSLATE() formulas" -ForegroundColor Cyan

        # --- Wait for Excel to calculate ---
        Write-Host "   [WAIT] Waiting for Excel AI to translate..." -ForegroundColor Yellow
        $excel.ScreenUpdating = $true
        $excel.Calculate()

        $maxWait = 120
        $elapsed = 0
        $interval = 3

        while ($elapsed -lt $maxWait) {
            Start-Sleep -Seconds $interval
            $elapsed += $interval

            $pending = 0
            for ($i = 0; $i -lt $targetCols.Count; $i++) {
                $tgtCol = $targetCols[$i]
                for ($r = $startRow; $r -le [Math]::Min($endRow, $startRow + 5); $r++) {
                    $val = $ws.Cells.Item($r, $tgtCol).Text
                    if ($val -match '#BUSY') {
                        $pending++
                    }
                }
            }

            if ($pending -eq 0) {
                Write-Host "   [OK] Translation complete! ($elapsed seconds)" -ForegroundColor Green
                break
            }

            Write-Host "   [WAIT] Still calculating... ($elapsed s, $pending cells pending)" -ForegroundColor DarkGray
        }

        if ($elapsed -ge $maxWait) {
            Write-Host "   [WARN] Timeout after $maxWait seconds. Some cells may not be translated." -ForegroundColor Yellow
        }

        # --- Paste as values (remove formulas) ---
        Write-Host "   [OK] Converting formulas to values..." -ForegroundColor Cyan
        for ($i = 0; $i -lt $targetCols.Count; $i++) {
            $tgtCol = $targetCols[$i]
            $colLetter = Get-ColLetter ($tgtCol - 1)
            $rangeAddr = "$($colLetter)$($startRow):$($colLetter)$($endRow)"
            try {
                $rng = $ws.Range($rangeAddr)
                $rng.Copy() | Out-Null
                $rng.PasteSpecial(-4163) | Out-Null  # xlPasteValues = -4163
                $excel.CutCopyMode = $false
            } catch {
                # Fallback: cell by cell
                for ($r = $startRow; $r -le $endRow; $r++) {
                    try {
                        $cell = $ws.Cells.Item($r, $tgtCol)
                        $val = $cell.Text
                        $cell.ClearContents()
                        $cell.Value2 = $val
                    } catch {}
                }
            }
        }
        # --- Clean up translation errors ---
        Write-Host "   [OK] Cleaning up any translation errors..." -ForegroundColor Cyan
        for ($i = 0; $i -lt $targetCols.Count; $i++) {
            $tgtCol = $targetCols[$i]
            $srcCol = $colsToTranslate[$i].SourceCol
            for ($r = $startRow; $r -le $endRow; $r++) {
                try {
                    $val = $ws.Cells.Item($r, $tgtCol).Text
                    if ($val -match '#CALC|#BUSY|#VALUE|#NAME') {
                        $srcVal = Invoke-WithRetry { $ws.Cells.Item($r, $srcCol).Text }
                        $ws.Cells.Item($r, $tgtCol).Value2 = $srcVal
                    }
                } catch {}
            }
        }

        # --- Save ---
        $excel.ScreenUpdating = $false
        $wb.SaveAs($outPath, 51)
        $wb.Close($false)

        Write-Host "   [SAVED] $outPath" -ForegroundColor Green
        Write-Host "   [DONE] Translated $formulaCount cells across $($colsToTranslate.Count) columns" -ForegroundColor Cyan

    } catch {
        Write-Host "   [ERROR] $($_.Exception.Message)" -ForegroundColor Red
        try { $wb.Close($false) } catch {}
    }
}

# --- Cleanup ---
$excel.Quit()
[System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel) | Out-Null
[GC]::Collect()

Write-Host "`n[DONE] All done! Translated files saved with _translated suffix." -ForegroundColor Green
Write-Host "   You can now import the translated files into the PMS system." -ForegroundColor DarkGray
