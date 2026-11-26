
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$OutputDir = Join-Path $Root "samples\generated-preview"

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

Add-Type -AssemblyName System.Drawing

$Width = 1100
$Height = 1450

$Samples = @(
    @{
        File = "bill-valid-01.png"
        Amount = "1.250.000 VND"
        Sender = "TRAN VAN A"
        Receiver = "NGUYEN THI B"
        SenderBank = "NGAN HANG MO PHONG A"
        ReceiverBank = "NGAN HANG MO PHONG B"
        Account = "**** 1234"
        Time = "25/11/2026 14:32:15"
        TransactionId = "DEMO-TXN-20261125-001"
    },
    @{
        File = "bill-valid-02.png"
        Amount = "2,500,000 VND"
        Sender = "LE VAN C"
        Receiver = "PHAM THI D"
        SenderBank = "NGAN HANG MO PHONG B"
        ReceiverBank = "NGAN HANG MO PHONG C"
        Account = "**** 5678"
        Time = "24/11/2026 09:15:40"
        TransactionId = "DEMO-TXN-20261124-002"
    },
    @{
        File = "bill-valid-03.png"
        Amount = "850 000 VND"
        Sender = "DO VAN E"
        Receiver = "HOANG THI F"
        SenderBank = "NGAN HANG MO PHONG C"
        ReceiverBank = "NGAN HANG MO PHONG A"
        Account = "**** 9012"
        Time = "20/11/2026 18:45:10"
        TransactionId = "DEMO-TXN-20261120-003"
    },
    @{
        File = "bill-anomaly-01.png"
        Amount = "3.000.000 VND"
        Sender = "NGUYEN VAN G"
        Receiver = "TRAN THI H"
        SenderBank = "NGAN HANG MO PHONG A"
        ReceiverBank = "NGAN HANG MO PHONG B"
        Account = "**** 2468"
        Time = "25/11/2026 11:20:00"
        TransactionId = ""
    },
    @{
        File = "bill-anomaly-02.png"
        Amount = "4.500.000 VND"
        Sender = "PHAM VAN K"
        Receiver = "LE THI M"
        SenderBank = "NGAN HANG MO PHONG B"
        ReceiverBank = "NGAN HANG MO PHONG C"
        Account = "**** 1357"
        Time = "31/12/2026 09:30:00"
        TransactionId = "DEMO-TXN-20261231-005"
    },
    @{
        File = "bill-anomaly-03.png"
        Amount = "1.00.000 VND"
        Sender = "TRAN VAN N"
        Receiver = "NGUYEN THI P"
        SenderBank = "NGAN HANG MO PHONG C"
        ReceiverBank = "NGAN HANG MO PHONG A"
        Account = "**** 8642"
        Time = "22/11/2026 13:10:00"
        TransactionId = "DEMO-TXN-20261122-006"
    }
)

function Draw-Text {
    param(
        [System.Drawing.Graphics]$Graphics,
        [string]$Text,
        [float]$X,
        [float]$Y,
        [System.Drawing.Font]$Font,
        [System.Drawing.Brush]$Brush
    )

    $Graphics.DrawString($Text, $Font, $Brush, $X, $Y)
}

function Draw-Field {
    param(
        [System.Drawing.Graphics]$Graphics,
        [string]$Label,
        [string]$Value,
        [float]$Y,
        [System.Drawing.Font]$LabelFont,
        [System.Drawing.Font]$ValueFont,
        [System.Drawing.Brush]$LabelBrush,
        [System.Drawing.Brush]$ValueBrush
    )

    Draw-Text $Graphics $Label 90 $Y $LabelFont $LabelBrush

    if (-not [string]::IsNullOrWhiteSpace($Value)) {
        Draw-Text $Graphics $Value 440 $Y $ValueFont $ValueBrush
    }
}

foreach ($Sample in $Samples) {
    $Bitmap = [System.Drawing.Bitmap]::new($Width, $Height)
    $Graphics = [System.Drawing.Graphics]::FromImage($Bitmap)

    $Graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $Graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $Graphics.Clear([System.Drawing.Color]::White)

    $TitleFont = [System.Drawing.Font]::new("Arial", 38, [System.Drawing.FontStyle]::Bold)
    $AmountFont = [System.Drawing.Font]::new("Arial", 44, [System.Drawing.FontStyle]::Bold)
    $SectionFont = [System.Drawing.Font]::new("Arial", 25, [System.Drawing.FontStyle]::Bold)
    $LabelFont = [System.Drawing.Font]::new("Arial", 21, [System.Drawing.FontStyle]::Regular)
    $ValueFont = [System.Drawing.Font]::new("Arial", 22, [System.Drawing.FontStyle]::Bold)
    $FooterFont = [System.Drawing.Font]::new("Arial", 19, [System.Drawing.FontStyle]::Bold)

    $Black = [System.Drawing.Brushes]::Black
    $Gray = [System.Drawing.Brushes]::DimGray
    $DarkBlue = [System.Drawing.Brushes]::MidnightBlue
    $Red = [System.Drawing.Brushes]::DarkRed

    Draw-Text $Graphics "DEMO - KHONG CO GIA TRI GIAO DICH" 90 45 $SectionFont $Red
    Draw-Text $Graphics "TRUSTPAY DEMO BANK" 90 125 $TitleFont $DarkBlue
    Draw-Text $Graphics "BIEN NHAN CHUYEN TIEN" 90 205 $SectionFont $Black
    Draw-Text $Graphics "Giao dich mo phong - Khong phai chung tu ngan hang" 90 255 $LabelFont $Gray

    Draw-Text $Graphics "SO TIEN MO PHONG" 90 355 $SectionFont $DarkBlue
    Write-Host "DEBUG FILE: $($Sample.File)"
    Write-Host "DEBUG AMOUNT: [$($Sample.Amount)]"
    Draw-Text $Graphics $Sample.Amount 90 415 $AmountFont $Black

    Draw-Text $Graphics "THONG TIN GIAO DICH" 90 540 $SectionFont $DarkBlue

    Draw-Field $Graphics "Loai giao dich" "Chuyen khoan mo phong" 610 $LabelFont $ValueFont $Gray $Black
    Draw-Field $Graphics "Ngan hang gui" $Sample.SenderBank 685 $LabelFont $ValueFont $Gray $Black
    Draw-Field $Graphics "Nguoi gui" $Sample.Sender 760 $LabelFont $ValueFont $Gray $Black
    Draw-Field $Graphics "Ngan hang nhan" $Sample.ReceiverBank 835 $LabelFont $ValueFont $Gray $Black
    Draw-Field $Graphics "Nguoi nhan" $Sample.Receiver 910 $LabelFont $ValueFont $Gray $Black
    Draw-Field $Graphics "Tai khoan nhan" $Sample.Account 985 $LabelFont $ValueFont $Gray $Black
    Draw-Field $Graphics "Thoi gian giao dich" $Sample.Time 1060 $LabelFont $ValueFont $Gray $Black
    Draw-Field $Graphics "Ma giao dich" $Sample.TransactionId 1135 $LabelFont $ValueFont $Gray $Black

    Draw-Text $Graphics "DAY LA DU LIEU KIEM THU TU TAO." 90 1280 $FooterFont $Red
    Draw-Text $Graphics "KHONG SU DUNG LAM BANG CHUNG THANH TOAN." 90 1325 $FooterFont $Red

    $OutputPath = Join-Path $OutputDir $Sample.File
    $Bitmap.Save($OutputPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $Graphics.Dispose()
    $Bitmap.Dispose()

    $TitleFont.Dispose()
    $AmountFont.Dispose()
    $SectionFont.Dispose()
    $LabelFont.Dispose()
    $ValueFont.Dispose()
    $FooterFont.Dispose()

    Write-Host "Generated: $OutputPath"
}

Write-Host "`n===== GENERATION SUMMARY ====="
Write-Host "Total: $($Samples.Count)"
Write-Host "Output: $OutputDir"
