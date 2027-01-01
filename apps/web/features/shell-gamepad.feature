Feature: Driving the shell with a controller
kernl owns the shell's only native controller reader (D-075). A pad drives the
focused applet; when no applet window holds the person's attention the pad drives
the shell itself, and one reserved trigger — the Guide button, or Select and Start
held together — gives the pad to the shell from an applet and back again (D-093).

  Background:
    Given a shell pad reader

  Scenario Outline: the Guide button hands the pad to the shell and back
    When the pad presses "Guide" in "<mode>" mode
    Then the pad commands "toggle-shell"

    Examples:
      | mode   |
      | applet |
      | shell  |

  Scenario Outline: the chord hands the pad to the shell and back once held
    When the pad holds "Select and Start" in "<mode>" mode
    And the pad is still holding it at 300 milliseconds
    Then the pad commands "toggle-shell"

    Examples:
      | mode   |
      | applet |
      | shell  |

  Scenario: a trigger the person keeps holding toggles the shell once
    When the pad holds "Guide" in "applet" mode
    And the pad is still holding it at 500 milliseconds
    Then the pad commanded "toggle-shell" once

  Scenario: the chord fires only after the person has held it
    When the pad holds "Select and Start" in "applet" mode
    Then the pad commanded nothing
    When the pad is still holding it at 299 milliseconds
    Then that frame commands nothing
    When the pad is still holding it at 300 milliseconds
    Then the pad commands "toggle-shell"
    When the pad is still holding it at 900 milliseconds
    Then that frame commands nothing
    And the pad commanded "toggle-shell" once

  Scenario: while an applet holds the pad the shell ignores everything else
    When the pad presses "A" in "applet" mode
    And the pad presses "B" in "applet" mode
    And the pad presses "Start" in "applet" mode
    And the pad presses "RB" in "applet" mode
    And the pad presses "right" in "applet" mode
    Then the pad commanded nothing

  Scenario: in shell mode the pad steps focus through the shell
    When the pad presses "right" in "shell" mode
    Then the pad commands "next"
    When the pad presses "down" in "shell" mode
    Then the pad commands "next"
    When the pad presses "left" in "shell" mode
    Then the pad commands "previous"
    When the pad presses "up" in "shell" mode
    Then the pad commands "previous"

  Scenario: the left stick steps focus like the d-pad
    When the pad tilts the left stick "right" in "shell" mode
    Then the pad commands "next"
    When the pad tilts the left stick "up" in "shell" mode
    Then the pad commands "previous"
    When the pad tilts the left stick "nowhere" in "shell" mode
    Then that frame commands nothing

  Scenario: a direction the person keeps holding repeats after a wait
    When the pad holds "right" in "shell" mode
    Then the pad commands "next"
    When the pad is still holding it at 300 milliseconds
    Then that frame commands nothing
    When the pad is still holding it at 400 milliseconds
    Then the pad commands "next"
    When the pad is still holding it at 520 milliseconds
    Then the pad commands "next"
    When the pad is still holding it at 600 milliseconds
    Then that frame commands nothing

  Scenario: in shell mode the pad's buttons are the shell's own acts
    When the pad presses "A" in "shell" mode
    Then the pad commands "activate"
    When the pad presses "B" in "shell" mode
    Then the pad commands "dismiss"
    When the pad presses "Start" in "shell" mode
    Then the pad commands "launcher"
    When the pad presses "RB" in "shell" mode
    Then the pad commands "window-next"
    When the pad presses "LB" in "shell" mode
    Then the pad commands "window-previous"

  Scenario: Select held with Start is the shell's chord, never Start alone
    When the pad holds "Select and Start" in "shell" mode
    Then the pad commanded nothing

  Scenario: a pad that is not the standard mapping is left alone
    Given a pad whose mapping is not standard
    When the pad holds "Guide" in "applet" mode
    Then the pad commanded nothing

  Scenario: no connected pad means no commands
    Given no pad is connected
    When the pad holds "Guide" in "applet" mode
    Then the pad commanded nothing

  Scenario: the shell's reserved controls never reach an applet
    Given an applet snapshot with "Guide" pressed
    When the shell masks its reserved controls
    Then the masked pad has no button pressed
    Given an applet snapshot with "Select and Start" pressed
    When the shell masks its reserved controls
    Then the masked pad has no button pressed
    Given an applet snapshot with "Select" pressed
    When the shell masks its reserved controls
    Then the masked pad has "Select" pressed

  Scenario: masking a reserved control keeps the pad the browser described
    Given an applet snapshot with "Guide" pressed
    When the shell masks its reserved controls
    Then the masked pad still reads as the pad at slot 0 in the standard mapping

  Scenario Outline: each pad command is one act of the shell in shell mode
    Given the shell is in "shell" mode
    When the shell runs the pad command "<command>"
    Then the shell's acts are "<acts>"

    Examples:
      | command         | acts            |
      | toggle-shell    | leave-shell     |
      | next            | focus-next      |
      | previous        | focus-previous  |
      | activate        | activate        |
      | dismiss         | dismiss         |
      | launcher        | launcher        |
      | window-next     | window-next     |
      | window-previous | window-previous |

  Scenario: with an applet holding the pad the trigger enters shell navigation
    Given the shell is in "applet" mode
    When the shell runs the pad command "toggle-shell"
    Then the shell's acts are "enter-shell"

  Scenario: the pad walks focus through the shell's controls and wraps
    Given the shell has the visible controls "launcher, tab, close"
    And the shell's control "hidden" is hidden
    When the shell steps focus forward
    Then focus is on "launcher"
    When the shell steps focus forward
    Then focus is on "tab"
    When the shell steps focus backward
    Then focus is on "launcher"
    When the shell steps focus backward
    Then focus is on "close"
    When the shell steps focus forward
    Then focus is on "launcher"

  Scenario: with nothing focused a backward step lands on the last control
    Given the shell has the visible controls "launcher, tab, close"
    When the shell steps focus backward
    Then focus is on "close"

  Scenario: focus that is not on a shell control steps onto the first or the last
    Given the shell has the visible controls "launcher, tab, close"
    And the shell's focus is outside its controls
    When the shell steps focus forward
    Then focus is on "launcher"
    When the shell's focus is outside its controls
    And the shell steps focus backward
    Then focus is on "close"

  Scenario: a shell with nothing to focus stays where it is
    Given the shell has the visible controls ""
    When the shell steps focus forward
    Then nothing holds focus

  Scenario: pressing activate clicks the focused control
    Given the shell has the visible controls "launcher, tab, close"
    When the shell steps focus forward
    And the shell activates the focused control
    Then the control "launcher" was clicked
    And the control "tab" was not clicked

  Scenario: activate does nothing without a focused control
    Given the shell has the visible controls "launcher"
    When the shell activates the focused control
    Then nothing was activated

  Scenario: activate does nothing on a control that cannot be clicked
    Given the shell has the visible controls "label"
    And the shell's control "label" cannot be clicked
    When the shell steps focus forward
    And the shell activates the focused control
    Then nothing was activated

  Scenario: the shoulders step through the shell's windows and wrap
    Given the shell lists the windows "notes, chat, store"
    And no window holds focus
    When the shell steps to the next window
    Then the shell focuses "notes"
    When the window "notes" holds focus
    And the shell steps to the next window
    Then the shell focuses "chat"
    When the window "store" holds focus
    When the shell steps to the next window
    Then the shell focuses "notes"
    When the shell steps to the previous window
    Then the shell focuses "store"

  Scenario: with no window focused the shoulders land on the first or the last
    Given the shell lists the windows "notes, chat, store"
    And no window holds focus
    When the shell steps to the next window
    Then the shell focuses "notes"
    Given no window holds focus
    When the shell steps to the previous window
    Then the shell focuses "store"

  Scenario: the shoulders step on from the applet the person left, not the head of the list
    Given the shell lists the windows "notes, chat, store"
    And no window holds focus
    And the last applet was "chat"
    When the shell steps to the next window
    Then the shell focuses "store"
    When no window holds focus
    When the shell steps to the previous window
    Then the shell focuses "notes"

  Scenario: a shell with no windows has nothing to step to
    Given the shell lists the windows ""
    When the shell steps to the next window
    Then the shell focuses nothing

  Scenario: the pad pump hands what its reader recognises to the shell
    Given a shell pad pump with no pad connected
    When a controller is connected
    And the pad pump's controller presses "right"
    And the pad pump runs a frame
    Then the pad pump commanded "next"
    And the pad pump has a frame scheduled

  Scenario: the pad pump reads only while a pad is connected
    Given a shell pad pump with no pad connected
    When the pad pump runs a frame
    Then the pad pump has stopped
    When a controller is connected
    Then the pad pump has a frame scheduled
    When the pad pump runs a frame
    Then the pad pump has a frame scheduled

  Scenario: stopping the pad pump cancels a frame that is waiting, harmlessly twice
    Given a shell pad pump with no pad connected
    When a controller is connected
    And the pad pump is stopped
    Then the pad pump has stopped
    When the pad pump is stopped
    Then the pad pump has stopped
