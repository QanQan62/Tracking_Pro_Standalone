VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "Sheet1"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = True
Attribute VB_Exposed = True
Private Sub Worksheet_Change(ByVal Target As Range)
    ' [DEACTIVATED] Luong Excel/VBA da ngung su dung.
    Exit Sub
    ' Chặn sự kiện khi có thay đổi ở ô quét Barcode C12
    If Not Intersect(Target, Me.Range("C12")) Is Nothing Then
        Dim barcode As String
        barcode = Trim(Target.Value)
        If barcode <> "" Then
            Application.EnableEvents = False
            
            Dim station As String: station = Me.Range("C6").Value
            Dim msnv As String: msnv = Me.Range("C8").Value
            Dim note As String: note = Me.Range("C14").Value
            
            If msnv = "" Or Len(msnv) <> 5 Then
                MsgBox "Vui long nhap MSNV gom 5 chu so!", vbExclamation, "Tracking Pro"
                Target.Value = ""
                Target.Select
                Application.EnableEvents = True
                Exit Sub
            End If
            
            If station = "" Then
                MsgBox "Vui long chon Tram lam viec!", vbExclamation, "Tracking Pro"
                Target.Value = ""
                Target.Select
                Application.EnableEvents = True
                Exit Sub
            End If
            
            Dim extracted As String
            extracted = ExtractOrders(barcode)
            
            Dim res As String
            
            If extracted <> "" Then
                ' ĐÂY LÀ QUÉT ĐƠN HÀNG (Có chứa mã RPRO)
                Dim currentBuffer As String
                currentBuffer = Me.Range("E14").Value
                
                If currentBuffer = "" Then
                    Me.Range("E14").Value = extracted
                Else
                    ' Ghép thêm mã mới vào bộ đệm, tránh trùng lặp
                    Dim newBuffer As String
                    newBuffer = currentBuffer
                    Dim parts() As String
                    parts = Split(extracted, ",")
                    Dim i As Integer
                    For i = LBound(parts) To UBound(parts)
                        If InStr(newBuffer, parts(i)) = 0 Then
                            newBuffer = newBuffer & "," & parts(i)
                        End If
                    Next i
                    Me.Range("E14").Value = newBuffer
                End If
                
                Dim cnt As Integer
                cnt = UBound(Split(Me.Range("E14").Value, ",")) - LBound(Split(Me.Range("E14").Value, ",")) + 1
                res = "v Da nhan " & cnt & " don hang. Vui long quet tiep ma Vi Tri (Ke/Xe)..."
                Me.Range("D12").Font.Color = RGB(0, 128, 0)
            Else
                ' ĐÂY LÀ QUÉT VỊ TRÍ / XE (Không chứa mã đơn RPRO)
                Dim ordersBuffer As String
                ordersBuffer = Me.Range("E14").Value
                
                If ordersBuffer <> "" Then
                    ' Tiến hành ghi nhận toàn bộ đơn trong bộ đệm vào vị trí vừa quét
                    res = ProcessOrders(ordersBuffer, station, msnv, barcode, "", note)
                    ' Xóa bộ đệm đơn hàng
                    Me.Range("E14").Value = ""
                    Me.Range("D12").Font.Color = RGB(0, 128, 0)
                Else
                    ' Bộ đệm đơn trống -> Check xem có phải là quét gán Xe vào Kệ không
                    Dim normalizedVal As String
                    normalizedVal = FormatOrderCode(barcode)
                    
                    If InStr(normalizedVal, "Xe-") = 1 Then
                        ' Nhận diện quét Xe
                        Me.Range("E12").Value = normalizedVal
                        res = "v Da nhan " & normalizedVal & ". Vui long quet Vi Tri ke tiep..."
                        Me.Range("D12").Font.Color = RGB(0, 0, 255)
                    Else
                        ' Quét vị trí kệ
                        Dim tempCart As String
                        tempCart = Me.Range("E12").Value
                        
                        If tempCart <> "" Then
                            ' Gán Xe vào vị trí kệ
                            res = UpdateCartPosition(tempCart, normalizedVal, msnv)
                            Me.Range("E12").Value = ""
                            Me.Range("D12").Font.Color = RGB(0, 128, 0)
                        Else
                            res = "x Chua co ma don hang duoc quet! Vui long quet Ma Don truoc."
                            Me.Range("D12").Font.Color = RGB(255, 0, 0)
                        End If
                    End If
                End If
            End If
            
            ' Hiển thị kết quả quét
            Me.Range("D12").Value = res
            
            ' Xóa ô quét để tiếp tục quét
            Target.Value = ""
            Target.Select
            Application.EnableEvents = True
        End If
    End If
    
    ' Chặn sự kiện khi có thay đổi ở ô Tra cứu G6
    If Not Intersect(Target, Me.Range("G6")) Is Nothing Then
        Dim searchCode As String
        searchCode = Trim(Target.Value)
        If searchCode <> "" Then
            Application.EnableEvents = False
            Dim info As String
            info = LookupOrderInfo(searchCode)
            Me.Range("G8").Value = info
            Application.EnableEvents = True
        End If
    End If
End Sub
