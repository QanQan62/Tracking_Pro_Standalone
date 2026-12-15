Attribute VB_Name = "TrackingProLogic"
' [DEACTIVATED] Luong Excel/VBA da ngung su dung, giu lai de tham khao.

' ====================================================================
' TRACKING PRO - CORE LOGIC MODULE (VBA)
' ====================================================================

Public Const TRAM_T1 = "Tram 1: Khu vuc Dan"
Public Const TRAM_T2 = "Tram 2: Khu vuc Cat"
Public Const TRAM_T3 = "Tram 3: Khu vuc Thanh hinh"
Public Const TRAM_T4 = "Tram 4: Khu vuc Hang khuon"
Public Const TRAM_T5 = "Tram 5: Khu vuc Hang Die-cut"
Public Const TRAM_T6 = "Tram 6: Kho tam"

' Tra ve thoi gian hien tai theo dinh dang ISO 8601 GMT+7
Public Function GetVNTime() As String
    Dim dt As Date
    dt = Now()
    GetVNTime = Format(dt, "yyyy-mm-ddThh:nn:ss") & "+07:00"
End Function

' Chuan hoa ma don hang / ma xe tuong tu JS
Public Function FormatOrderCode(ByVal raw As String) As String
    Dim code As String
    code = UCase(Trim(raw))
    
    ' Chuan hoa ma xe: "Xe - 123" -> "Xe-123"
    Dim regXe As Object
    Set regXe = CreateObject("VBScript.RegExp")
    regXe.IgnoreCase = True
    regXe.Pattern = "^XE\s*-?\s*(\d+)$"
    
    If regXe.Test(code) Then
        FormatOrderCode = "Xe-" & regXe.Execute(code)(0).SubMatches(0)
        Exit Function
    End If
    
    ' Pattern RPRO-xxxxxx-xxxx
    Dim regRpro As Object
    Set regRpro = CreateObject("VBScript.RegExp")
    regRpro.Pattern = "^RPRO-\d{6}-\d{4}$"
    If regRpro.Test(code) Then
        FormatOrderCode = code
        Exit Function
    End If
    
    ' 10 so lien tiep
    Dim reg10 As Object
    Set reg10 = CreateObject("VBScript.RegExp")
    reg10.Pattern = "^\d{10}$"
    If reg10.Test(code) Then
        FormatOrderCode = "RPRO-" & Left(code, 6) & "-" & Right(code, 4)
        Exit Function
    End If
    
    ' xxxxxx-xxxx
    Dim reg6_4 As Object
    Set reg6_4 = CreateObject("VBScript.RegExp")
    reg6_4.Pattern = "^\d{6}-\d{4}$"
    If reg6_4.Test(code) Then
        FormatOrderCode = "RPRO-" & code
        Exit Function
    End If
    
    ' RPRO + 10 so
    Dim regRpro10 As Object
    Set regRpro10 = CreateObject("VBScript.RegExp")
    regRpro10.Pattern = "^RPRO\d{10}$"
    If regRpro10.Test(code) Then
        FormatOrderCode = "RPRO-" & Mid(code, 5, 6) & "-" & Right(code, 4)
        Exit Function
    End If
    
    ' RPR-xxxxxx-xxxx (bi mat chu O)
    Dim regRprDash As Object
    Set regRprDash = CreateObject("VBScript.RegExp")
    regRprDash.Pattern = "^RPR-\d{6}-\d{4}$"
    If regRprDash.Test(code) Then
        FormatOrderCode = "RPRO-" & Mid(code, 5)
        Exit Function
    End If
    
    ' RPR + xxxxxx-xxxx
    Dim regRprNoDash As Object
    Set regRprNoDash = CreateObject("VBScript.RegExp")
    regRprNoDash.Pattern = "^RPR\d{6}-\d{4}$"
    If regRprNoDash.Test(code) Then
        FormatOrderCode = "RPRO-" & Mid(code, 4)
        Exit Function
    End If
    
    ' Fallback tim RPR
    If InStr(code, "RPR") > 0 Then
        Dim idx As Integer
        idx = InStr(code, "RPR") + 3
        If Mid(code, idx, 1) = "O" Or Mid(code, idx, 1) = "0" Then
            idx = idx + 1
        End If
        If Mid(code, idx, 1) = "-" Then
            idx = idx + 1
        End If
        Dim remPart As String
        remPart = Mid(code, idx)
        
        Dim regMatch As Object
        Set regMatch = CreateObject("VBScript.RegExp")
        regMatch.Pattern = "(\d{6})-(\d{4})"
        If regMatch.Test(remPart) Then
            Dim matches As Object
            Set matches = regMatch.Execute(remPart)
            FormatOrderCode = "RPRO-" & matches(0).SubMatches(0) & "-" & matches(0).SubMatches(1)
            Exit Function
        End If
    End If
    
    FormatOrderCode = code
End Function

' Kiem tra ma don hang hop le
Public Function IsValidOrderCode(ByVal code As String) As Boolean
    Dim reg As Object
    Set reg = CreateObject("VBScript.RegExp")
    reg.Pattern = "^RPRO-\d{6}-\d{4}$"
    IsValidOrderCode = reg.Test(code)
End Function

' Trich xuat cac ma don hang tu chuoi scan co chua thong tin rac
Public Function ExtractOrders(ByVal rawText As String) As String
    Dim normalizedText As String
    normalizedText = UCase(Trim(rawText))
    
    normalizedText = Replace(normalizedText, "RPR", "|RPR")
    normalizedText = Replace(normalizedText, ",", "|")
    
    Dim parts() As String
    parts = Split(normalizedText, "|")
    
    Dim result As String
    result = ""
    
    Dim i As Integer
    For i = LBound(parts) To UBound(parts)
        Dim cleanCode As String
        cleanCode = FormatOrderCode(Trim(parts[i]))
        If IsValidOrderCode(cleanCode) Then
            If result = "" Then
                result = cleanCode
            Else
                If InStr(result, cleanCode) = 0 Then
                    result = result & "," & cleanCode
                End If
            End If
        End If
    Next i
    
    ExtractOrders = result
End Function


' Ghi logs vao sheet TrackingLogs
Public Sub WriteLog(ByVal orderCode As String, ByVal action As String, ByVal fromStation As String, ByVal toStation As String, ByVal note As String)
    Dim ws As Worksheet
    Set ws = ThisWorkbook.Sheets("TrackingLogs")
    Dim nextRow As Long
    nextRow = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row + 1
    
    ws.Cells(nextRow, 1).Value = GetVNTime()
    ws.Cells(nextRow, 2).Value = orderCode
    ws.Cells(nextRow, 3).Value = action
    ws.Cells(nextRow, 4).Value = fromStation
    ws.Cells(nextRow, 5).Value = toStation
    ws.Cells(nextRow, 6).Value = note
End Sub

' Gan xe vao vi tri
Public Function UpdateCartPosition(ByVal maXe As String, ByVal viTriMoi As String, ByVal msnv As String) As String
    On Error GoTo ErrHand
    Dim ws As Worksheet
    Set ws = ThisWorkbook.Sheets("TrackingCarts")
    
    Dim maXeNorm As String
    maXeNorm = FormatOrderCode(maXe)
    
    If InStr(maXeNorm, "Xe-") <> 1 Then
        UpdateCartPosition = "x Dang kiem xe khong hop le (Phai co dang Xe-***)"
        Exit Function
    End If
    
    Dim cell As Range
    Dim found As Boolean
    found = False
    
    Dim lastRow As Long
    lastRow = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row
    
    If lastRow > 1 Then
        For Each cell In ws.Range("A2:A" & lastRow)
            If cell.Value = maXeNorm Then
                cell.Offset(0, 1).Value = viTriMoi
                cell.Offset(0, 2).Value = msnv
                cell.Offset(0, 3).Value = GetVNTime()
                found = True
                Exit For
            End If
        Next cell
    End If
    
    If Not found Then
        Dim nextRow As Long
        nextRow = lastRow + 1
        ws.Cells(nextRow, 1).Value = maXeNorm
        ws.Cells(nextRow, 2).Value = viTriMoi
        ws.Cells(nextRow, 3).Value = msnv
        ws.Cells(nextRow, 4).Value = GetVNTime()
    End If
    
    ' Ghi vao tracking log cho Xe
    WriteLog maXeNorm, "Gan Vi Tri", "", viTriMoi, "MSNV: " & msnv
    
    UpdateCartPosition = "v Da gan " & maXeNorm & " vao " & viTriMoi
    Exit Function
ErrHand:
    UpdateCartPosition = "x Loi: " & Err.Description
End Function

' Xuly don hang
Public Function ProcessOrders(ByVal codesStr As String, ByVal tramMoi As String, ByVal msnv As String, ByVal viTriMoi As String, ByVal loaiHangInput As String, ByVal ghiChu As String) As String
    On Error GoTo ErrHand
    Dim wsOrders As Worksheet
    Set wsOrders = ThisWorkbook.Sheets("TrackingOrders")
    
    ' Chuan hoa va tach chuoi nhieu ma don hang
    Dim normalizedText As String
    normalizedText = UCase(Trim(codesStr))
    
    ' Thay the "RPR" thanh "|RPR" de tach cac don bi dinh vao nhau
    normalizedText = Replace(normalizedText, "RPR", "|RPR")
    ' Thay the dau phay thanh "|"
    normalizedText = Replace(normalizedText, ",", "|")
    
    Dim lines() As String
    lines = Split(normalizedText, "|")

    
    Dim successCount As Integer
    successCount = 0
    
    Dim i As Integer
    For i = LBound(lines) To UBound(lines)
        Dim rawCode As String
        rawCode = Trim(lines(i))
        If rawCode <> "" Then
            Dim codeNorm As String
            codeNorm = FormatOrderCode(rawCode)
            
            If IsValidOrderCode(codeNorm) Then
                ' Tim kiem don hang cu
                Dim cell As Range
                Dim foundRow As Long
                foundRow = 0
                
                Dim lastRow As Long
                lastRow = wsOrders.Cells(wsOrders.Rows.Count, 1).End(xlUp).Row
                
                If lastRow > 1 Then
                    For Each cell In wsOrders.Range("A2:A" & lastRow)
                        If cell.Value = codeNorm Then
                            foundRow = cell.Row
                            Exit For
                        End If
                    Next cell
                End If
                
                ' Lay loai hang mac dinh neu khong co
                Dim finalLoaiHang As String
                finalLoaiHang = ""
                If foundRow > 0 Then
                    finalLoaiHang = wsOrders.Cells(foundRow, 2).Value
                End If
                
                If tramMoi = TRAM_T1 And loaiHangInput <> "" Then
                    finalLoaiHang = loaiHangInput
                End If
                
                If finalLoaiHang = "" Then
                    If tramMoi = TRAM_T1 Or tramMoi = TRAM_T6 Then
                        If loaiHangInput <> "" Then finalLoaiHang = loaiHangInput Else finalLoaiHang = "Chua phan loai"
                    ElseIf tramMoi = TRAM_T2 Or tramMoi = TRAM_T3 Or tramMoi = TRAM_T4 Then
                        finalLoaiHang = "Hang Khuon"
                    ElseIf tramMoi = TRAM_T5 Then
                        finalLoaiHang = "Hang Die-cut"
                    Else
                        finalLoaiHang = "Chua phan loai"
                    End If
                End If
                
                Dim locText As String
                locText = viTriMoi
                If ghiChu <> "" Then locText = locText & " (Ghi chu: " & ghiChu & ")"
                
                Dim thoiGian As String
                thoiGian = GetVNTime()
                
                If foundRow > 0 Then
                    ' Cap nhat
                    Dim tramCu As String
                    tramCu = wsOrders.Cells(foundRow, 4).Value
                    Dim viTriCu As String
                    viTriCu = wsOrders.Cells(foundRow, 5).Value
                    
                    Dim viTriFinal As String
                    If tramMoi = tramCu And InStr(viTriCu, viTriMoi) = 0 Then
                        viTriFinal = viTriCu & ", " & locText
                    Else
                        viTriFinal = locText
                    End If
                    
                    Dim msgAction As String
                    If tramMoi = tramCu Then msgAction = "Cap nhat" Else msgAction = "Di chuyen"
                    
                    wsOrders.Cells(foundRow, 2).Value = finalLoaiHang
                    wsOrders.Cells(foundRow, 3).Value = msnv
                    wsOrders.Cells(foundRow, 4).Value = tramMoi
                    wsOrders.Cells(foundRow, 5).Value = viTriFinal
                    wsOrders.Cells(foundRow, 6).Value = thoiGian
                    
                    WriteLog codeNorm, msgAction, tramCu, tramMoi, viTriFinal & " (boi " & msnv & ")"
                Else
                    ' Them moi
                    Dim nextRow As Long
                    nextRow = lastRow + 1
                    If nextRow < 2 Then nextRow = 2
                    
                    wsOrders.Cells(nextRow, 1).Value = codeNorm
                    wsOrders.Cells(nextRow, 2).Value = finalLoaiHang
                    wsOrders.Cells(nextRow, 3).Value = msnv
                    wsOrders.Cells(nextRow, 4).Value = tramMoi
                    wsOrders.Cells(nextRow, 5).Value = locText
                    wsOrders.Cells(nextRow, 6).Value = thoiGian
                    
                    WriteLog codeNorm, "Khoi tao", "N/A", tramMoi, locText & " (boi " & msnv & ")"
                End If
                
                successCount = successCount + 1
            End If
        End If
    Next i
    
    ProcessOrders = "v Da xu ly thanh cong " & successCount & " don hang."
    Exit Function
ErrHand:
    ProcessOrders = "x Loi: " & Err.Description
End Function

' Tra cuu don hang
Public Function LookupOrderInfo(ByVal codeInp As String) As String
    Dim codeNorm As String
    codeNorm = FormatOrderCode(codeInp)
    
    Dim wsOrders As Worksheet
    Set wsOrders = ThisWorkbook.Sheets("TrackingOrders")
    Dim wsCarts As Worksheet
    Set wsCarts = ThisWorkbook.Sheets("TrackingCarts")
    Dim wsLogs As Worksheet
    Set wsLogs = ThisWorkbook.Sheets("TrackingLogs")
    
    ' Tim kiem thong tin don hang
    Dim cell As Range
    Dim foundRow As Long
    foundRow = 0
    
    Dim lastRow As Long
    lastRow = wsOrders.Cells(wsOrders.Rows.Count, 1).End(xlUp).Row
    
    If lastRow > 1 Then
        For Each cell In wsOrders.Range("A2:A" & lastRow)
            If cell.Value = codeNorm Then
                foundRow = cell.Row
                Exit For
            End If
        Next cell
    End If
    
    If foundRow = 0 Then
        LookupOrderInfo = "x Khong tim thay don hang: " & codeNorm
        Exit Function
    End If
    
    Dim category As String: category = wsOrders.Cells(foundRow, 2).Value
    Dim msnv As String: msnv = wsOrders.Cells(foundRow, 3).Value
    Dim station As String: station = wsOrders.Cells(foundRow, 4).Value
    Dim location As String: location = wsOrders.Cells(foundRow, 5).Value
    Dim updatedAt As String: updatedAt = wsOrders.Cells(foundRow, 6).Value
    
    ' Bac cau qua Xe
    Dim regXe As Object
    Set regXe = CreateObject("VBScript.RegExp")
    regXe.Global = True
    regXe.Pattern = "Xe\s*-?\s*(\d+)"
    
    Dim matches As Object
    Dim finalLocation As String
    finalLocation = location
    
    If regXe.Test(location) Then
        Set matches = regXe.Execute(location)
        Dim i As Integer
        Dim resolved() As String
        ReDim resolved(0 To matches.Count - 1)
        
        For i = 0 To matches.Count - 1
            Dim num As String
            num = matches(i).SubMatches(0)
            Dim maXe As String
            maXe = "Xe-" & num
            
            ' Tim vi tri xe
            Dim cCell As Range
            Dim foundCartRow As Long
            foundCartRow = 0
            
            Dim lastCartRow As Long
            lastCartRow = wsCarts.Cells(wsCarts.Rows.Count, 1).End(xlUp).Row
            If lastCartRow > 1 Then
                For Each cCell In wsCarts.Range("A2:A" & lastCartRow)
                    If cCell.Value = maXe Then
                        foundCartRow = cCell.Row
                        Exit For
                    End If
                Next cCell
            End If
            
            If foundCartRow > 0 Then
                Dim xeLoc As String
                xeLoc = wsCarts.Cells(foundCartRow, 2).Value
                If xeLoc <> "" And xeLoc <> TRAM_T1 And xeLoc <> TRAM_T2 And xeLoc <> TRAM_T3 And xeLoc <> TRAM_T4 And xeLoc <> TRAM_T5 And xeLoc <> TRAM_T6 Then
                    resolved(i) = xeLoc & " (tren " & maXe & ")"
                    ' Chuyen tram display neu dang o cac tram san xuat
                    If station = TRAM_T3 Or station = TRAM_T4 Then
                        station = TRAM_T4
                    End If
                Else
                    resolved(i) = maXe
                End If
            Else
                resolved(i) = maXe
            End If
        Next i
        finalLocation = Join(resolved, ", ")
    End If
    
    ' Thong tin co ban
    Dim res As String
    res = "--- THONG TIN DON HANG ---" & vbCrLf
    res = res & "Ma don: " & codeNorm & vbCrLf
    res = res & "Phan loai: " & category & vbCrLf
    res = res & "MSNV: " & msnv & vbCrLf
    res = res & "Tram hien tai: " & station & vbCrLf
    res = res & "Vi tri: " & finalLocation & vbCrLf
    res = res & "Cap nhat: " & updatedAt & vbCrLf & vbCrLf
    
    ' Lay danh sach logs
    res = res & "--- LICH SU DI CHUYEN ---" & vbCrLf
    Dim logRow As Long
    Dim logLastRow As Long
    logLastRow = wsLogs.Cells(wsLogs.Rows.Count, 1).End(xlUp).Row
    
    Dim logCount As Integer
    logCount = 0
    
    ' Quet nguoc tu duoi len de logs moi nhat len dau
    For logRow = logLastRow To 2 Step -1
        If wsLogs.Cells(logRow, 2).Value = codeNorm Then
            res = res & "[" & wsLogs.Cells(logRow, 1).Value & "] " & _
                  wsLogs.Cells(logRow, 3).Value & ": " & _
                  wsLogs.Cells(logRow, 4).Value & " -> " & wsLogs.Cells(logRow, 5).Value & _
                  " | " & wsLogs.Cells(logRow, 6).Value & vbCrLf
            logCount = logCount + 1
        End If
    Next logRow
    
    If logCount = 0 Then
        res = res & "(Khong co lich su)" & vbCrLf
    End If
    
    LookupOrderInfo = res
End Function

' Dong bo Master Data tu Turso va nap vao sheet MasterOrders
Public Sub SyncMasterData()
    On Error GoTo ErrHand
    Dim shell As Object
    Set shell = CreateObject("WScript.Shell")
    
    Dim cmd As String
    cmd = "cmd.exe /c node """ & ThisWorkbook.Path & "\sync.js"""
    
    Dim exitCode As Integer
    exitCode = shell.Run(cmd, 0, True)
    
    If exitCode <> 0 Then
        MsgBox "Dong bo loi! Vui long kiem tra lai ket noi hoac Node.js.", vbCritical, "Tracking Pro"
        Exit Sub
    End If
    
    Dim csvPath As String
    csvPath = ThisWorkbook.Path & "\master_orders.csv"
    
    If Dir(csvPath) = "" Then
        MsgBox "Khong tim thay file du lieu dong bo!", vbCritical, "Tracking Pro"
        Exit Sub
    End If
    
    Dim wsMaster As Worksheet
    Set wsMaster = ThisWorkbook.Sheets("MasterOrders")
    wsMaster.Cells.Clear
    
    With wsMaster.QueryTables.Add(Connection:="TEXT;" & csvPath, Destination:=wsMaster.Range("A1"))
        .TextFileParseType = xlDelimited
        .TextFileCommaDelimiter = True
        .Refresh BackgroundQuery:=False
    End With
    
    ' Xoa query table de tranh nang file
    If wsMaster.QueryTables.Count > 0 Then
        wsMaster.QueryTables(1).Delete
    End If
    
    MsgBox "Da dong bo du lieu thanh cong!", vbInformation, "Tracking Pro"
    Exit Sub
ErrHand:
    MsgBox "Loi: " & Err.Description, vbCritical, "Tracking Pro"
End Sub

