@supporter @session
Feature: App icon catalog and session restore
  The current app icon catalog stays independent of any entitlement, while
  session restore preserves groups but never private tabs.

  @F17-1 @F17 @all @D6
  Scenario: A current app icon can be selected
    When I choose the app icon "sunrise-dark"
    Then the app icon "sunrise-dark" is applied

  @F17-2 @F17 @all
  Scenario: A retired icon choice falls back to Sunrise
    When I choose the app icon "ember"
    Then the app icon "sunrise" is applied

  @F18-1 @F18 @all @D8
  Scenario: Relaunch restores groups but not private tabs
    Given a group "work" with 2 tabs
    And a group "play" with 1 tab
    And one private tab open
    When I relaunch the app
    Then the group "work" is restored with its 2 tabs
    And the group "play" is restored with its 1 tab
    And no private tab is restored
