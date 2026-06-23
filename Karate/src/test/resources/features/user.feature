Feature: Users API Testing

  Scenario: Get User Details
    Given url 'https://reqres.in/api/users/2'
    When method GET
    Then status 200
    And match response.data.id == 2
    And match response.data.first_name == 'Janet'
    * print response
