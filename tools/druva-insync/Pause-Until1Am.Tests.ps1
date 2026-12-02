$path = Join-Path $PSScriptRoot 'Pause-Until1Am.ps1'
$tokens = $null
$errors = $null
$script = [System.Management.Automation.Language.Parser]::ParseFile($path, [ref] $tokens, [ref] $errors)
if ($errors) { throw ($errors | Out-String) }
$definition = $script.Find({ param($node)
    $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Get-NextOneAm'
}, $false)
. ([scriptblock]::Create($definition.Extent.Text))

Describe 'Next 1 AM calculation' {
    It 'uses today before 1 AM' {
        (Get-NextOneAm ([datetime] '2026-12-02T00:59:59')) | Should Be ([datetime] '2026-12-02T01:00:00')
    }

    It 'uses tomorrow at 1 AM' {
        (Get-NextOneAm ([datetime] '2026-12-02T01:00:00')) | Should Be ([datetime] '2026-12-03T01:00:00')
    }

    It 'rolls over to the next year on December 31' {
        (Get-NextOneAm ([datetime] '2026-12-31T15:00:00')) | Should Be ([datetime] '2027-01-01T01:00:00')
    }
}
