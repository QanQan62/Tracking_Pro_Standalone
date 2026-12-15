# [DEACTIVATED] Luồng Excel/VBA đã ngừng sử dụng, giữ lại để tham khảo.
# GenerateExcel.ps1 - PowerShell script to create TrackingPro.xlsm with VBA logic & Data Validation

$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false

# Create workbook
$wb = $excel.Workbooks.Add()

# Create sheets
$sheets = @("GiaoDien", "TrackingOrders", "TrackingCarts", "TrackingLogs", "MasterOrders", "Config")

# Rename Sheet1 and add others
$wsGiaoDien = $wb.Sheets.Item(1)
$wsGiaoDien.Name = "GiaoDien"

for ($i = 1; $i -lt $sheets.Length; $i++) {
    $ws = $wb.Sheets.Add([System.Reflection.Missing]::Value, $wb.Sheets.Item($wb.Sheets.Count))
    $ws.Name = $sheets[$i]
}

# Style GiaoDien Sheet
$wsG = $wb.Sheets.Item("GiaoDien")
$wsG.Cells.Font.Name = "Segoe UI"

# Title block
$wsG.Range("B2:H4").Merge()
$wsG.Range("B2").Value = "HE THONG QUET THEO DOI DON HANG - TRACKING PRO"
$wsG.Range("B2").Font.Size = 14
$wsG.Range("B2").Font.Bold = $true
$wsG.Range("B2").Font.Color = 0xFFFFFF # White
$wsG.Range("B2").Interior.Color = 0x8F361B # Dark Blue (#1B368F)
$wsG.Range("B2").HorizontalAlignment = -4108 # Center
$wsG.Range("B2").VerticalAlignment = -4108 # Center

# Labels and Input Form Area
$wsG.Range("B6").Value = "CHON TRAM LAME VIEC:"
$wsG.Range("B6").Font.Bold = $true
$wsG.Range("C6").Value = "Tram 1: Khu vuc Dan" # Default

# Add Data Validation for Station C6
$dvC6 = $wsG.Range("C6").Validation
$dvC6.Delete()
$dvC6.Add(3, 1, 1, "Tram 1: Khu vuc Dan,Tram 2: Khu vuc Cat,Tram 3: Khu vuc Thanh hinh,Tram 4: Khu vuc Hang khuon,Tram 5: Khu vuc Hang Die-cut,Tram 6: Kho tam")
$dvC6.IgnoreBlank = $true
$dvC6.InCellDropdown = $true

$wsG.Range("B8").Value = "MA SO NHAN VIEN (MSNV):"
$wsG.Range("B8").Font.Bold = $true
$wsG.Range("C8").Value = "12345"

$wsG.Range("B10").Value = "CHE DO QUET:"
$wsG.Range("B10").Font.Bold = $true
$wsG.Range("C10").Value = "Quet Don Hang (WORK_ORDER)"

# Add Data Validation for Scan Mode C10
$dvC10 = $wsG.Range("C10").Validation
$dvC10.Delete()
$dvC10.Add(3, 1, 1, "Quet Don Hang (WORK_ORDER),Quet Vi Tri (WORK_LOCATION),Gan Xe Vao Ke (MAP_CART_TO_LOC)")
$dvC10.IgnoreBlank = $true
$dvC10.InCellDropdown = $true

$wsG.Range("B12").Value = "QUET MA DON / XE TAI DAY:"
$wsG.Range("B12").Font.Bold = $true
$wsG.Range("C12").Value = ""
$wsG.Range("C12").Interior.Color = 0xEAEAEA # Light gray highlight for scanner focus

$wsG.Range("B14").Value = "GHI CHU / THONG TIN PHU:"
$wsG.Range("B14").Font.Bold = $true
$wsG.Range("C14").Value = ""

# Search Area
$wsG.Range("F6").Value = "TRA CUU MA DON HANG:"
$wsG.Range("F6").Font.Bold = $true
$wsG.Range("G6").Value = ""
$wsG.Range("G6").Interior.Color = 0xE1F5FE # Light blue

$wsG.Range("F8").Value = "KET QUA TRA CUU:"
$wsG.Range("F8").Font.Bold = $true
$wsG.Range("G8").Value = "(Nhap ma don vao o tren de xem lich su...)"
$wsG.Range("G8:H18").Merge()
$wsG.Range("G8").VerticalAlignment = -4160 # Top

# Formatting input boxes
$wsG.Range("C6:D6").Merge()
$wsG.Range("C8:D8").Merge()
$wsG.Range("C10:D10").Merge()
$wsG.Range("C12:D12").Merge()
$wsG.Range("C14:D14").Merge()

# Border styles
$wsG.Range("B6:D14").Borders.LineStyle = 1
$wsG.Range("F6:H18").Borders.LineStyle = 1

# Auto-fit columns
$wsG.Columns.Item(2).ColumnWidth = 25
$wsG.Columns.Item(3).ColumnWidth = 35
$wsG.Columns.Item(6).ColumnWidth = 25
$wsG.Columns.Item(7).ColumnWidth = 45

# Sheet Headers for other sheets
# TrackingOrders
$wsO = $wb.Sheets.Item("TrackingOrders")
$wsO.Cells.Item(1, 1).Value = "order_code"
$wsO.Cells.Item(1, 2).Value = "category"
$wsO.Cells.Item(1, 3).Value = "msnv"
$wsO.Cells.Item(1, 4).Value = "station"
$wsO.Cells.Item(1, 5).Value = "location"
$wsO.Cells.Item(1, 6).Value = "updated_at"
$wsO.Range("A1:F1").Font.Bold = $true

# TrackingCarts
$wsC = $wb.Sheets.Item("TrackingCarts")
$wsC.Cells.Item(1, 1).Value = "code"
$wsC.Cells.Item(1, 2).Value = "location"
$wsC.Cells.Item(1, 3).Value = "updated_by"
$wsC.Cells.Item(1, 4).Value = "updated_at"
$wsC.Range("A1:D1").Font.Bold = $true

# TrackingLogs
$wsL = $wb.Sheets.Item("TrackingLogs")
$wsL.Cells.Item(1, 1).Value = "timestamp"
$wsL.Cells.Item(1, 2).Value = "order_code"
$wsL.Cells.Item(1, 3).Value = "action"
$wsL.Cells.Item(1, 4).Value = "from_station"
$wsL.Cells.Item(1, 5).Value = "to_station"
$wsL.Cells.Item(1, 6).Value = "note"
$wsL.Range("A1:F1").Font.Bold = $true

# Save Workbook
$outPath = Join-Path $pwd "TrackingPro.xlsm"
$wb.SaveAs($outPath, 52)
$wb.Close()
$excel.Quit()

Write-Host "Excel file generated successfully"
